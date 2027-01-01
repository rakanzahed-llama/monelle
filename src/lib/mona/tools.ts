/**
 * Ask Monelle's tools. Read tools answer from her data through finance.ts. Write
 * tools never write: they return a pending proposal that the app shows as a
 * card, and nothing changes until she taps Confirm.
 *
 * Pure: give it her household and today's date. Used on the server.
 */
import { dueDayOf, everyWords } from '../days'
import type Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import {
  monthEnd,
  overspendCauses,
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
  whatIf,
  tightReason,
  readyBy,
  weeklyToMonthly,
  type WhatIfChanges,
  type Household,
  noIncomeCover,
  outlook,
  debtsWithoutPayment,
  monthlyFromBill,
  nextBillDate,
  supportStatusFor,
  dueDateIn,
  addDays,
  sumMoney,
  type SupportStatus,
  spendableBalance,
  type BigSumStep,
  noAmountSet,
} from '../finance'
import { ADVISER_KEY, KIND_LABEL, PAUSE_STEPS, bigSumView, stepTitle } from '../big-sum'
import { MILESTONE_LABEL, goalsSummary, kindInfo } from '../goals'
import { daysToCheck } from '../days'
import { pathFor } from '../path'
import { toArrangementPayments, toArrangements, toChildCosts, toHousehold, toSupportRecords, toSupportSources, type HouseholdData } from '../household-data'
import { verdictText } from '../afford-text'
import { titleCase, vendorKey } from '../bank'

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
    description: 'Every budget category with its id, bucket (fixed, variable or flexible), monthly limit, spent and left this month, owner, and due day for fixed bills. A flexible one with monthly_limit null has no amount of its own: she spends it from her spending money as one total, so never call it a $0 budget or over budget. If she wants to split it: open My month, tap Spending money, then Split my spending money; or use set_budget for one. Use the ids with add_spending and set_budget.',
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
    name: 'get_month_spending',
    description:
      'One month of her spending, this month or one of the last three: her spending money for that month and how much counted against it, each type of spending with its limit and what was spent, which went over and by how much (extra spent on essentials comes out of spending money), and the biggest payments. Use it for "where did my money go", "why did it run low" or anything about a past month. Limits are her current ones.',
    input_schema: {
      type: 'object',
      properties: { month: { type: 'string', description: 'YYYY-MM, e.g. 2026-11. This month or up to three months back.' } },
      additionalProperties: false,
      required: ['month'],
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
    name: 'what_if',
    description:
      'Her plan now and with a change she is thinking about, side by side, the same as Plan ahead, What if. Nothing is saved. Give only the changes she mentioned: her own monthly pay becomes own_income; support_stops; a bill (bill_id from list_budgets, a fixed one) becomes bill_new_amount; a new_monthly_cost; or a one_off sum added to savings (negative if taken out).',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        own_income: { type: 'number', description: 'Her own monthly pay (not support), in dollars.' },
        support_stops: { type: 'boolean' },
        bill_id: { type: 'string' },
        bill_new_amount: { type: 'number' },
        new_monthly_cost: { type: 'number' },
        one_off: { type: 'number' },
      },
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
    name: 'include_bank_payment',
    description:
      'Propose adding one payment from her bank (item_id from list_bank_inbox) to her budget, as the Include button on Bank payments does. Only money going out. category_id from list_budgets (variable or flexible); defaults to the suggested one. Shows her a card; nothing is saved until she taps Confirm.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: { item_id: { type: 'string' }, category_id: { type: 'string' } },
      additionalProperties: false,
      required: ['item_id'],
    },
  },
  {
    name: 'skip_bank_payment',
    description:
      'Propose skipping one payment from her bank (item_id from list_bank_inbox), so it never counts in her budget. always_skip_vendor: also skip everything from this vendor from now on (Always skip this vendor). Shows her a card; nothing is saved until she taps Confirm.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: { item_id: { type: 'string' }, always_skip_vendor: { type: 'boolean' } },
      additionalProperties: false,
      required: ['item_id'],
    },
  },
  {
    name: 'update_balance',
    description:
      'Propose changing the balance of one account (what is in it) or debt (what she still owes) on What’s mine. id from list_accounts_and_debts. Shows her a card with what she owns minus what she owes before and after; nothing is saved until she taps Confirm. This only updates the record; it never moves money.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: { kind: { type: 'string', enum: ['account', 'debt'] }, id: { type: 'string' }, new_balance: { type: 'number' } },
      additionalProperties: false,
      required: ['kind', 'id', 'new_balance'],
    },
  },
  {
    name: 'add_bill',
    description:
      'Propose adding a new bill to her plan: a fixed amount with a due day (like a phone bill or childcare). It can come every month, every 3 or 6 months, or once a year: give the whole bill and Monelle works out what to put aside each month. Shows her a card with her spending money each month before and after; nothing is saved until she taps Confirm. To change a bill she already has, use set_budget.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: { name: { type: 'string' }, amount: { type: 'number', description: 'Dollars each time the bill comes (the whole bill, not a monthly share).' }, every_months: { type: 'number', enum: [1, 3, 6, 12], description: 'Months between payments. Left out: every month.' }, next_due_on: { type: 'string', description: 'YYYY-MM-DD. Only for a bill that does not come every month: the next date it is due. Leave it out if she hasn’t said.' }, due_day: { type: 'number', description: 'Monthly bills only. Day of the month, 1-28. Leave it out if she hasn’t said: don’t guess.' } },
      additionalProperties: false,
      required: ['name', 'amount'],
    },
  },
  {
    name: 'add_goal',
    description:
      'Propose a new savings goal: what it is for, how much she needs, and how much to put aside each week or month (0 or left out: only Sunday leftovers). Shows her a card with when she would get there and her spending money before and after; nothing is saved until she taps Confirm. Not for the safety cushion, which she already has on Goals.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        target: { type: 'number', description: 'Dollars she needs in all.' },
        amount: { type: 'number', description: 'Dollars each week or month.' },
        every: { type: 'string', enum: ['week', 'month'], description: 'Defaults to month.' },
        kind: { type: 'string', enum: ['feeling_safe', 'home', 'kids', 'freedom', 'future', 'other'], description: 'feeling_safe: safety money; home; kids; freedom: something fun; future: later in life; other.' },
      },
      additionalProperties: false,
      required: ['title', 'target'],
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

export const WRITE_TOOLS = new Set(['record_support_payment', 'add_to_goal', 'add_child_cost', 'mark_arrangement_paid', 'include_bank_payment', 'skip_bank_payment', 'update_balance', 'add_bill', 'add_goal', 'add_spending', 'set_budget'])
/** Run on the server with her session (they read storage and call the model), not by runTool. */
export const DOCUMENT_TOOLS = new Set(['list_documents', 'ask_document'])

// ---------------------------------------------------------------- proposals

/** undone: she tapped Confirm, then Undo on the toast. */
export type ProposalStatus = 'pending' | 'confirmed' | 'cancelled' | 'failed' | 'undone'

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
      /** categoryLeft is null for a type of spending with no amount of its own. */
      impact: { categoryLeft: { before: number; after: number } | null; monthLeft: { before: number; after: number } }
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
  | {
      id: string
      kind: 'bank_include'
      status: ProposalStatus
      itemId: string
      description: string
      amount: number
      date: IsoDate
      categoryId: string
      categoryName: string
      /** categoryLeft is null for a type of spending with no amount of its own. */
      impact: { categoryLeft: { before: number; after: number } | null; monthLeft: { before: number; after: number } }
      noted?: boolean
    }
  | {
      id: string
      kind: 'bank_skip'
      status: ProposalStatus
      itemId: string
      description: string
      amount: number
      date: IsoDate
      /** Set when she wants this vendor always skipped: the vendor name. */
      alwaysVendor: string | null
      /** Other payments waiting from the same vendor that the rule would skip too. */
      alsoSkips: number
      noted?: boolean
    }
  | {
      id: string
      kind: 'update_balance'
      status: ProposalStatus
      target: 'account' | 'debt'
      targetId: string
      name: string
      from: number
      to: number
      /** Joint or former-partner items don't change what she owns minus owes. */
      counted: boolean
      impact: { net: { before: number; after: number } }
      noted?: boolean
    }
  | {
      id: string
      kind: 'add_bill'
      status: ProposalStatus
      name: string
      amount: number
      dueDay: number
      /** True when she didn't say the day, so dueDay is only a placeholder. */
      dayNotSure?: boolean
      /** A bill that doesn't come every month: `amount` is the whole bill, `monthly` what to put aside. */
      everyMonths?: number
      monthly?: number
      nextDueOn?: IsoDate | null
      impact: { allowance: { before: number; after: number } }
      noted?: boolean
    }
  | {
      id: string
      kind: 'add_goal'
      status: ProposalStatus
      title: string
      goalKind: 'feeling_safe' | 'home' | 'kids' | 'freedom' | 'future' | 'other'
      target: number
      /** Per week or per month, as she said it. 0: only Sunday leftovers. */
      amount: number
      cadence: 'week' | 'month'
      monthly: number
      readyBy: IsoDate | null
      impact: { allowance: { before: number; after: number } }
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
const WhatIf = z.object({
  own_income: z.number().finite().min(0).max(1_000_000).optional(),
  support_stops: z.boolean().optional(),
  bill_id: z.string().min(1).max(64).optional(),
  bill_new_amount: z.number().finite().min(0).max(1_000_000).optional(),
  new_monthly_cost: z.number().finite().min(0).max(1_000_000).optional(),
  one_off: z.number().finite().min(-10_000_000).max(10_000_000).optional(),
})
const BankInclude = z.object({ item_id: z.string().min(1).max(64), category_id: z.string().min(1).max(64).optional() })
const BankSkip = z.object({ item_id: z.string().min(1).max(64), always_skip_vendor: z.boolean().optional() })
const UpdateBalance = z.object({ kind: z.enum(['account', 'debt']), id: z.string().min(1).max(64), new_balance: z.number().finite().min(0).max(100_000_000) })
const AddBill = z.object({ name: z.string().trim().min(1).max(60), amount: z.number().finite().positive().max(1_000_000), due_day: z.number().int().min(1).max(31).optional(), every_months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).optional(), next_due_on: z.iso.date().optional() })
const AddGoal = z.object({
  title: z.string().trim().min(1).max(60),
  target: z.number().finite().positive().max(10_000_000),
  amount: z.number().finite().min(0).max(1_000_000).optional(),
  every: z.enum(['week', 'month']).optional(),
  kind: z.enum(['feeling_safe', 'home', 'kids', 'freedom', 'future', 'other']).optional(),
})
const Recent = z.object({ limit: z.number().int().min(1).max(30).optional() })
const MonthArg = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'month must be YYYY-MM') })

export class ToolInputError extends Error {}

export interface ToolOutcome {
  /** What the model sees. */
  result: unknown
  proposal?: Proposal
}

/** For someone with nothing coming in: what she has, and how long it covers her costs. */
function noIncomeFacts(h: Household) {
  const c = noIncomeCover(h)
  return { note: 'No money is coming in, so there is no spending money to work out.', her_own_checking_and_savings: c?.money ?? null, whole_months_of_costs_it_covers: c?.months ?? null }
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
          // No income: a "shortfall" and minus figures would only alarm her. Say how far her own money goes.
          ...(s.plan.income <= 0 ? { no_income: noIncomeFacts(h) } : {}),
          ...(s.plan.income <= 0 ? {} : {
          flexible_allowance: s.plan.flexibleAllowance,
          flexible_spent_this_month: s.flexibleSpent,
          left_to_spend_this_month: s.leftThisMonth,
          weekly_flexible_budget: s.weekly,
          week_started: s.weekStart,
          left_this_week: s.leftThisWeek,
          monthly_shortfall: s.plan.shortfall,
          }),
          ...(debtsWithoutPayment(h.debts).length ? { debts_with_no_monthly_payment_yet: debtsWithoutPayment(h.debts).map((x) => x.name) } : {}),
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
              ...(i.day_checked === false ? { day_not_checked: true } : { usual_day: i.pay_day }),
              status: supportState(i.pay_day, today, d.receipts.some((r) => r.income_source_id === i.id && r.month === d.month && r.status !== 'missed'), i.day_checked !== false),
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
            monthly_limit: noAmountSet(c.bucket, c.monthly_limit) ? null : c.monthly_limit,
            spent: cs?.spent ?? 0,
            left: c.every_months > 1 || noAmountSet(c.bucket, c.monthly_limit) ? null : (cs?.left ?? c.monthly_limit),
            ...(c.every_months > 1 ? { comes: everyWords(c.every_months), whole_bill: c.bill_amount, next_due: nextBillDate(h.categories.find((x) => x.id === c.id)!, today) } : {}),
            owner: c.owner,
            ...(c.bucket === 'fixed' ? { ...(c.every_months > 1 ? {} : { due_day: c.due_day }), ...(c.day_checked === false ? { day_not_checked: true } : {}) } : {}),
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
    case 'get_month_spending': {
      const { month } = parse(MonthArg, input)
      const first = `${month}-01` as IsoDate
      const thisMonth = monthStart(today)
      // fetchHousehold loads this month and the three before it.
      const oldest = monthStart(addDays(monthStart(addDays(monthStart(addDays(thisMonth, -1)), -1)), -1))
      if (first > thisMonth) throw new ToolInputError('That month hasn’t happened yet.')
      if (first < oldest) throw new ToolInputError(`Monelle can only look back to ${oldest.slice(0, 7)}.`)
      const isNow = first === thisMonth
      const rows = (isNow ? d.transactions : d.recentTransactions).filter((t) => t.spent_on.startsWith(month))
      const hm = { ...h, transactions: rows.map((t) => ({ id: t.id, categoryId: t.category_id, amount: t.amount, spentOn: t.spent_on as IsoDate })) }
      const asOf = isNow ? today : monthEnd(first)
      const s = monthSpending(hm, asOf)
      const causes = overspendCauses(hm, asOf, 5)
      const biggest = [...rows].sort((a, b) => b.amount - a.amount || b.spent_on.localeCompare(a.spent_on)).slice(0, 5)
      return {
        result: {
          month,
          finished: !isNow,
          ...(s.plan.income <= 0
            ? { no_income: noIncomeFacts(h) }
            : { spending_money: s.plan.flexibleAllowance, counted_against_spending_money: s.flexibleSpent, spending_money_left: s.leftThisMonth }),
          total_recorded: sumMoney(rows.map((t) => t.amount)),
          payments_recorded: rows.length,
          by_type: s.categories
            .filter((c) => c.bucket !== 'fixed' || c.spent > 0)
            .map((c) => ({ name: catName(c.categoryId), kind: c.bucket, limit: noAmountSet(c.bucket, c.limit) ? null : c.limit, spent: c.spent }))
            .sort((a, b) => b.spent - a.spent),
          went_over: causes.categories.map((c) => ({ name: catName(c.categoryId), kind: c.bucket, over_by: c.overBy, note: c.bucket === 'variable' ? 'The extra came out of spending money.' : undefined })),
          biggest_payments: biggest.map((t) => ({ date: t.spent_on, amount: t.amount, for: catName(t.category_id), note: t.note })),
          ...(rows.length === 0 ? { note: 'Nothing was recorded that month.' } : {}),
        },
      }
    }
    case 'list_bills':
      // The next 5 weeks, and bigger bills that don't come every month up to a year away.
      return { result: upcoming(h, today, 366).filter((b) => b.daysAway <= 35 || b.everyMonths > 1).map((b) => ({ kind: b.kind, name: b.name, amount: b.amount, ...(b.everyMonths > 1 ? { comes: everyWords(b.everyMonths) } : {}), date: b.date, days_away: b.daysAway, owner: b.owner, ...(b.dayChecked ? {} : { day_not_checked: true }) })) }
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
            amount: c?.amount ?? null,
            how_often: everyWords(c?.everyMonths ?? 1),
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
          ...(r.own
            ? { her_own_money: { before: r.own.before, after: r.own.after }, months_of_costs_it_covers_after: r.own.monthsAfter }
            : { left_this_week: r.week, left_this_month: r.month, ...(noAmountSet(cat.bucket, cat.monthly_limit) ? {} : { left_in_this_part_of_plan: r.category }), from_savings: r.fromSavings, safety_cushion_later_by_weeks: r.emergencyDelayWeeks }),
          days_left_in_month: r.daysLeftInMonth,
        },
      }
    }
    case 'list_accounts_and_debts': {
      const pos = position(h)
      return {
        result: {
          accounts: d.accounts.map((a) => ({ id: a.id, name: a.name, kind: ACCOUNT_WORDS[a.account_type] ?? a.account_type, whose: OWNER_WORDS[a.owner], balance: a.balance, at: a.institution, counts_toward_safety_cushion: a.owner === 'mine' && a.account_type === 'savings', last_checked: a.updated_at.slice(0, 10) })),
          debts: d.debts.map((x) => ({ id: x.id, name: x.name, whose: OWNER_WORDS[x.owner], owed: x.balance, lender: x.lender, interest_rate_pct: x.interest_rate, least_to_pay_each_month: x.payment_checked ? x.minimum_payment : null, ...(x.payment_checked ? {} : { payment_not_checked: true }), last_checked: x.updated_at.slice(0, 10) })),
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
            ...(src.dayChecked === false ? { day_not_checked: true } : { usual_day: src.payDay }),
            months: s.entries.map((e) => ({ month: e.month.slice(0, 7), due: e.dayChecked ? e.dueDate : null, expected: e.expected, arrived: e.received, arrived_on: e.receivedOn, status: SUPPORT_WORDS[e.status] })),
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
          ...(() => {
            const r = tightReason(la, h, today)
            return r
              ? {
                  why_tight: {
                    short_by: r.shortBy,
                    lowest_on: r.lowestOn,
                    is_timing: r.timing,
                    note: r.timing ? 'Her plan adds up over the month; money goes out before the next money in arrives.' : 'Her plan is short each month: more goes out than comes in.',
                    goes_out_from: r.from,
                    bills: r.bills.map((b) => ({ name: b.name, amount: -b.amount, date: b.date })),
                    saving: r.saving,
                    everyday_spending: r.everyday,
                    next_money_in: r.nextIn ? { name: r.nextIn.name, amount: r.nextIn.amount, date: r.nextIn.date, is_support: r.nextIn.kind === 'support' } : null,
                    months_affected: r.months,
                    spend_less_each_week_to_cover_it: r.perWeekLess,
                  },
                }
              : {}
          })(),
          ...(daysToCheck(d).length ? { days_not_checked: daysToCheck(d).map((x) => x.name), days_note: 'These days are guesses, so the weeks may be wrong until she checks them.' } : {}),
          lowest_point: la.lowest,
          // The same weeks the screen calls "Not enough" and "A bit tight".
          tight_weeks: outlook(la, h).tight.map((w) => ({ from: w.from, to: w.to, how: w.level === 'short' ? 'not enough' : 'a bit tight', lowest: w.lowest, lowest_on: w.lowestOn })),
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
            id: i.id,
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
    case 'what_if': {
      const a = parse(WhatIf, input)
      let billChange: WhatIfChanges['billChange'] = null
      if (a.bill_id || a.bill_new_amount !== undefined) {
        const bill = d.categories.find((c) => c.id === a.bill_id && c.bucket === 'fixed' && c.system_key !== 'debt_minimums')
        if (!bill || a.bill_new_amount === undefined) throw new ToolInputError('For a bill change give bill_id (a fixed bill from list_budgets) and bill_new_amount.')
        billChange = { categoryId: bill.id, amount: a.bill_new_amount }
      }
      const changes: WhatIfChanges = { ownIncome: a.own_income ?? null, supportStops: a.support_stops ?? false, billChange, newMonthlyCost: a.new_monthly_cost ?? null, oneOff: a.one_off ?? null }
      if (!changes.ownIncome && changes.ownIncome !== 0 && !changes.supportStops && !billChange && !changes.newMonthlyCost && !changes.oneOff) throw new ToolInputError('Give at least one change.')
      const r = whatIf(h, changes)
      const sideOf = (x: typeof r.before) => ({
        money_in: x.plan.income,
        bills_and_essentials: x.plan.essentials,
        saving: x.plan.savings,
        spending_money_each_month: x.plan.flexibleAllowance,
        spending_money_each_week: x.weekly,
        owns_minus_owes: x.net,
        safety_cushion_target: x.emergency.target,
        months_to_safety_cushion: x.emergency.monthsToTarget,
      })
      return {
        result: {
          now: sideOf(r.before),
          with_the_change: sideOf(r.after),
          change: { spending_money_each_month: r.change.flexibleAllowance, spending_money_each_week: r.change.weekly, owns_minus_owes: r.change.net },
          plan_short_each_month: r.after.plan.flexibleAllowance < 0 ? -r.after.plan.flexibleAllowance : null,
          note: 'Nothing has been saved. She can try this herself under More, then Plan ahead, then What if.',
        },
      }
    }
    case 'include_bank_payment': {
      const a = parse(BankInclude, input)
      const item = d.bankItems.find((i) => i.id === a.item_id && i.status === 'review')
      if (!item) throw new ToolInputError('Unknown item_id, or it is no longer waiting. Use an id from list_bank_inbox.')
      if (item.amount <= 0) throw new ToolInputError('That is money coming in, which isn’t spending. Offer skip_bank_payment instead.')
      const catId = a.category_id ?? item.suggested_category_id
      const cat = d.categories.find((c) => c.id === catId)
      if (!cat || cat.bucket === 'fixed') throw new ToolInputError('Choose what it was for: a variable or flexible category_id from list_budgets.')
      const check = affordCheck(h, today, item.amount, cat.id)
      const proposal: Proposal = {
        id: newId(),
        kind: 'bank_include',
        status: 'pending',
        itemId: item.id,
        description: titleCase(item.description.toLowerCase()),
        amount: roundMoney(item.amount),
        date: item.posted_on,
        categoryId: cat.id,
        categoryName: cat.name,
        impact: { categoryLeft: noAmountSet(cat.bucket, cat.monthly_limit) ? null : check.category, monthLeft: check.month },
      }
      return { proposal, result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has been saved.', proposal_id: proposal.id } }
    }
    case 'skip_bank_payment': {
      const a = parse(BankSkip, input)
      const item = d.bankItems.find((i) => i.id === a.item_id && i.status === 'review')
      if (!item) throw new ToolInputError('Unknown item_id, or it is no longer waiting. Use an id from list_bank_inbox.')
      const key = a.always_skip_vendor ? vendorKey(item.description) : ''
      if (a.always_skip_vendor && !key) throw new ToolInputError('The vendor name can’t be read from this payment. Skip just this one.')
      const alsoSkips = key ? d.bankItems.filter((i) => i.id !== item.id && i.status === 'review' && i.amount > 0 && i.description.toLowerCase().includes(key)).length : 0
      const proposal: Proposal = {
        id: newId(),
        kind: 'bank_skip',
        status: 'pending',
        itemId: item.id,
        description: titleCase(item.description.toLowerCase()),
        amount: roundMoney(item.amount),
        date: item.posted_on,
        alwaysVendor: key ? titleCase(key) : null,
        alsoSkips,
      }
      return { proposal, result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has been saved.', proposal_id: proposal.id, other_waiting_payments_also_skipped: alsoSkips, ...(alsoSkips ? { also: `This one card also skips the other ${alsoSkips} waiting from this vendor. Don’t make another card for them.` } : {}) } }
    }
    case 'update_balance': {
      const a = parse(UpdateBalance, input)
      const row = a.kind === 'account' ? d.accounts.find((x) => x.id === a.id) : d.debts.find((x) => x.id === a.id)
      if (!row) throw new ToolInputError(`Unknown ${a.kind} id. Use an id from list_accounts_and_debts.`)
      const to = roundMoney(a.new_balance)
      const after: Household =
        a.kind === 'account' ? { ...h, accounts: h.accounts.map((x) => (x.id === a.id ? { ...x, balance: to } : x)) } : { ...h, debts: h.debts.map((x) => (x.id === a.id ? { ...x, balance: to } : x)) }
      const proposal: Proposal = {
        id: newId(),
        kind: 'update_balance',
        status: 'pending',
        target: a.kind,
        targetId: row.id,
        name: row.name,
        from: row.balance,
        to,
        counted: row.owner === 'mine',
        impact: { net: { before: position(h).net, after: position(after).net } },
      }
      return { proposal, result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has been saved.', proposal_id: proposal.id } }
    }
    case 'add_bill': {
      const a = parse(AddBill, input)
      const name = a.name.trim()
      if (d.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new ToolInputError(`She already has "${name}". To change its amount, use set_budget.`)
      const amount = roundMoney(a.amount)
      const every = a.every_months ?? 1
      const next = every > 1 ? (a.next_due_on ?? null) : null
      const monthly = monthlyFromBill(amount, every)
      const dueDay = next ? dueDayOf(next) : Math.min(28, Math.max(1, a.due_day ?? 1))
      const after: Household = { ...h, categories: [...h.categories, { id: 'new-bill', name, bucket: 'fixed', monthlyLimit: monthly, dueDay, owner: 'mine' }] }
      const proposal: Proposal = {
        id: newId(),
        kind: 'add_bill',
        status: 'pending',
        name,
        amount,
        dueDay,
        ...((every > 1 ? next === null : a.due_day === undefined) ? { dayNotSure: true } : {}),
        ...(every > 1 ? { everyMonths: every, monthly, nextDueOn: next } : {}),
        impact: { allowance: { before: plan(h).flexibleAllowance, after: plan(after).flexibleAllowance } },
      }
      return { proposal, result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has been saved.', proposal_id: proposal.id, spending_money_each_month_after: proposal.impact.allowance.after } }
    }
    case 'add_goal': {
      const a = parse(AddGoal, input)
      const cadence = a.every ?? 'month'
      const amount = roundMoney(a.amount ?? 0)
      const monthly = cadence === 'week' ? weeklyToMonthly(amount) : amount
      const target = roundMoney(a.target)
      const after: Household = { ...h, goals: [...h.goals, { id: 'new-goal', title: a.title, isEmergencyFund: false, targetAmount: target, currentAmount: 0, monthlyContribution: monthly }] }
      const proposal: Proposal = {
        id: newId(),
        kind: 'add_goal',
        status: 'pending',
        title: a.title.trim(),
        goalKind: a.kind ?? 'other',
        target,
        amount,
        cadence,
        monthly,
        readyBy: monthly > 0 ? readyBy(target, monthly, today) : null,
        impact: { allowance: { before: plan(h).flexibleAllowance, after: plan(after).flexibleAllowance } },
      }
      return {
        proposal,
        result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has been saved, and Monelle never moves money.', proposal_id: proposal.id, ready_by: proposal.readyBy },
      }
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
      const supportStatus = supportStatusFor(expected, amount, receivedOn, dueDateIn(month, src.payDay), src.dayChecked !== false)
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
        impact: { categoryLeft: noAmountSet(cat.bucket, cat.monthly_limit) ? null : check.category, monthLeft: check.month },
      }
      return { proposal, result: { status: 'awaiting_her_confirmation', note: 'A card is now shown to her with Confirm and Cancel. Nothing has been saved.', proposal_id: proposal.id } }
    }
    case 'set_budget': {
      const a = parse(SetBudget, input)
      const cat = d.categories.find((c) => c.id === a.category_id)
      if (!cat) throw new ToolInputError('Unknown category_id. Use list_budgets.')
      if (cat.system_key === 'debt_minimums') throw new ToolInputError('This bill is set automatically from her debts. She can change debt minimums on What’s mine.')
      if (cat.every_months > 1) throw new ToolInputError(`${cat.name} comes ${everyWords(cat.every_months)}, so it can't be changed here. Tell her: open My month, tap Bills, then Edit under ${cat.name}.`)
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
/**
 * A card this turn already covers: the same change twice, the same bank payment twice,
 * or a second "always skip" for the same vendor. The server shows only the first.
 */
export function coveredBy(p: Proposal, shown: readonly Proposal[]): Proposal | undefined {
  const withoutId = (x: Proposal) => JSON.stringify({ ...x, id: '' })
  return shown.find((o) => {
    if (o.status !== 'pending') return false
    if (p.kind === 'bank_skip' && o.kind === 'bank_skip' && p.alwaysVendor && p.alwaysVendor === o.alwaysVendor) return true
    if ((p.kind === 'bank_skip' || p.kind === 'bank_include') && (o.kind === 'bank_skip' || o.kind === 'bank_include') && p.itemId === o.itemId) return true
    return withoutId(p) === withoutId(o)
  })
}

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
      case 'bank_include':
        return `bank payment "${p.description}" of ${money(p.amount)} added to ${p.categoryName}`
      case 'bank_skip':
        return `bank payment "${p.description}" skipped${p.alwaysVendor ? `, and ${p.alwaysVendor} will always be skipped` : ''}`
      case 'update_balance':
        return `${p.name} balance changed from ${money(p.from)} to ${money(p.to)}`
      case 'add_bill':
        return `bill "${p.name}" of ${money(p.amount)} ${everyWords(p.everyMonths ?? 1)} added, ${p.dayNotSure ? 'due day not known yet' : p.nextDueOn ? `next due ${p.nextDueOn}` : `due on day ${p.dueDay}`}`
      case 'add_goal':
        return `goal "${p.title}" added (${money(p.target)}, ${money(p.amount)} a ${p.cadence})`
    }
  }
  if (p.status === 'confirmed') return `(She tapped Confirm: ${what()}.)`
  if (p.status === 'cancelled') return `(She tapped Cancel on the card for ${what()}; nothing changed.)`
  if (p.status === 'undone') return `(She tapped Confirm, then Undo: ${what()} was taken back, so nothing changed.)`
  if (p.status === 'failed') return '(The change on the last card could not be saved; nothing changed.)'
  return null
}
