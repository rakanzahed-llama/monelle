/**
 * Ask Monelle's confirmation cards: what each card shows, and what it saves on Confirm.
 * The tools in tools.ts only propose. Nothing here runs until she taps Confirm, and
 * every change goes through the same helpers the screens use.
 */
import { everyWords } from '../days'
import { formatMoney as fmt } from '../format'
import { monthName, ordinal, shortDate } from '../dates'
import type { IsoDate } from '../finance'
import { alwaysSkipOps, includeOps, skipOps } from '../bank-actions'
import { putAsideOps } from '../goal-actions'
import { kindInfo } from '../goals'
import type { HouseholdData } from '../household-data'
import type { Op } from '../household'
import { markArrangementPaidOps, recordSupportOps } from '../support-actions'
import type { Proposal } from './tools'

export interface CardRow {
  label: string
  value: string
  /** The number after the arrow is below zero, or the news is bad. */
  warn?: boolean
}

export interface CardView {
  label: string
  title: string
  rows: CardRow[]
  /** A plain line under the rows, if any. */
  note?: string
}

const owedWords = (n: number) => (n > 0 ? `They owe you ${fmt(n)}` : n < 0 ? `You owe them ${fmt(-n)}` : 'Even')
/** The balance before and after, said the short way when it stays on one side. Positive: her former partner owes her. */
function balanceRow(b: { before: number; after: number }): CardRow {
  if (b.before >= 0 && b.after >= 0) return { label: 'Your former partner owes you', value: `${fmt(b.before)} → ${fmt(b.after)}` }
  if (b.before <= 0 && b.after <= 0) return { label: 'You owe your former partner', value: `${fmt(-b.before)} → ${fmt(-b.after)}` }
  return { label: 'Balance', value: `${owedWords(b.before)} → ${owedWords(b.after)}` }
}
const STATUS_WORDS = { received: 'Received', late: 'Late', partial: 'Part of it', missed: 'Missed' } as const
const monthYear = (iso: IsoDate) => `${monthName(iso)} ${iso.slice(0, 4)}`

export function cardView(p: Proposal, supportName = 'Support payments'): CardView {
  switch (p.kind) {
    case 'add_spending':
      return {
        label: 'Add spending',
        title: 'Add this spending?',
        rows: [
          { label: 'Amount', value: fmt(p.amount) },
          { label: 'What for', value: p.categoryName },
          { label: 'Date', value: shortDate(p.date) },
          ...(p.note ? [{ label: 'Note', value: p.note }] : []),
          ...(p.impact.categoryLeft ? [{ label: `${p.categoryName} left`, value: `${fmt(p.impact.categoryLeft.before)} → ${fmt(p.impact.categoryLeft.after)}`, warn: p.impact.categoryLeft.after < 0 }] : []),
          { label: 'Spending money left', value: `${fmt(p.impact.monthLeft.before)} → ${fmt(p.impact.monthLeft.after)}`, warn: p.impact.monthLeft.after < 0 },
        ],
      }
    case 'set_budget':
      return {
        label: 'Change your plan',
        title: 'Change this amount?',
        rows: [
          { label: p.categoryName, value: `${fmt(p.from)} → ${fmt(p.to)} a month` },
          { label: 'Spending money each month', value: `${fmt(p.impact.allowance.before)} → ${fmt(p.impact.allowance.after)}`, warn: p.impact.allowance.after < 0 },
        ],
      }
    case 'record_support':
      return {
        label: supportName,
        title: `Record ${monthName(p.month)}’s payment?`,
        rows: [
          { label: 'Month', value: monthYear(p.month) },
          { label: 'Expected', value: fmt(p.expected) },
          { label: 'Arrived', value: p.amount > 0 ? `${fmt(p.amount)} on ${shortDate(p.receivedOn ?? p.month)}` : 'Nothing' },
          { label: 'Recorded as', value: STATUS_WORDS[p.supportStatus], warn: p.supportStatus !== 'received' },
          { label: 'Unpaid so far', value: `${fmt(p.impact.unpaid.before)} → ${fmt(p.impact.unpaid.after)}` },
        ],
        note: p.replaces ? `This replaces what you recorded for ${monthName(p.month)} before.` : undefined,
      }
    case 'add_to_goal':
      return {
        label: 'Your goals',
        title: `Add this to ${p.goalTitle}?`,
        rows: [
          { label: 'Amount', value: fmt(p.amount) },
          { label: 'Date', value: shortDate(p.date) },
          { label: 'Saved', value: `${fmt(p.impact.saved.before)} → ${fmt(p.impact.saved.after)} of ${fmt(p.impact.target)}` },
        ],
        note: 'Monelle doesn’t move money. If it’s still in your everyday account, move it to your savings in your bank app.',
      }
    case 'add_child_cost':
      return p.costKind === 'cost'
        ? {
            label: 'Shared costs',
            title: 'Add this cost for the children?',
            rows: [
              { label: 'What', value: p.what },
              { label: 'Amount', value: fmt(p.amount) },
              { label: 'Who paid', value: p.paidBy === 'me' ? 'You' : 'Your former partner' },
              { label: 'Your share', value: `${p.herSharePct}%` },
              { label: 'Date', value: shortDate(p.date) },
              balanceRow(p.impact.balance),
            ],
          }
        : {
            label: 'Shared costs',
            title: 'Record this payment between you?',
            rows: [
              { label: 'Who paid', value: p.paidBy === 'me' ? 'You paid your former partner' : 'Your former partner paid you' },
              { label: 'Amount', value: fmt(p.amount) },
              { label: 'Date', value: shortDate(p.date) },
              ...(p.what ? [{ label: 'Note', value: p.what }] : []),
              balanceRow(p.impact.balance),
            ],
          }
    case 'arrangement_paid':
      return {
        label: 'What you agreed',
        title: 'Mark this as paid?',
        rows: [
          { label: 'What', value: p.title },
          { label: 'Month', value: monthYear(p.month) },
          { label: 'Paid by', value: 'Your former partner' },
        ],
      }
    case 'bank_include':
      return {
        label: 'Bank payments',
        title: 'Add this bank payment to your budget?',
        rows: [
          { label: 'Payment', value: p.description },
          { label: 'Amount', value: fmt(p.amount) },
          { label: 'Date', value: shortDate(p.date) },
          { label: 'What for', value: p.categoryName },
          ...(p.impact.categoryLeft ? [{ label: `${p.categoryName} left`, value: `${fmt(p.impact.categoryLeft.before)} → ${fmt(p.impact.categoryLeft.after)}`, warn: p.impact.categoryLeft.after < 0 }] : []),
          { label: 'Spending money left', value: `${fmt(p.impact.monthLeft.before)} → ${fmt(p.impact.monthLeft.after)}`, warn: p.impact.monthLeft.after < 0 },
        ],
      }
    case 'bank_skip':
      return {
        label: 'Bank payments',
        title: p.alwaysVendor ? `Always skip ${p.alwaysVendor}?` : 'Skip this bank payment?',
        rows: [
          { label: 'Payment', value: p.description },
          { label: 'Amount', value: fmt(Math.abs(p.amount)) },
          { label: 'Date', value: shortDate(p.date) },
        ],
        note: p.alwaysVendor
          ? `It won’t count in your budget, and nor will anything else from ${p.alwaysVendor}${p.alsoSkips ? `, including ${p.alsoSkips} more waiting now` : ''}. You can change this on Bank payments.`
          : 'It won’t count in your budget.',
      }
    case 'update_balance':
      return {
        label: 'What’s mine',
        title: p.target === 'account' ? `Update ${p.name}?` : `Update what you owe on ${p.name}?`,
        rows: [
          { label: p.target === 'account' ? 'Balance' : 'Still owed', value: `${fmt(p.from)} → ${fmt(p.to)}` },
          ...(p.counted ? [{ label: 'What you own minus what you owe', value: `${fmt(p.impact.net.before)} → ${fmt(p.impact.net.after)}`, warn: p.impact.net.after < 0 }] : []),
        ],
        note: p.counted ? 'This only updates your record. It doesn’t move money.' : 'This is shared or your former partner’s, so it isn’t counted as yours. This only updates your record.',
      }
    case 'add_bill':
      return {
        label: 'My month',
        title: `Add ${p.name} to your bills?`,
        rows: [
          ...(p.everyMonths
            ? [
                { label: 'The bill', value: `${fmt(p.amount)} ${everyWords(p.everyMonths)}` },
                { label: 'Put aside each month', value: fmt(p.monthly ?? 0) },
                { label: 'Next due', value: p.nextDueOn ? `${shortDate(p.nextDueOn)}, ${p.nextDueOn.slice(0, 4)}` : 'Not sure yet' },
              ]
            : [
                { label: 'Amount each month', value: fmt(p.amount) },
                { label: 'Due on', value: p.dayNotSure ? 'Not sure yet' : `The ${ordinal(p.dueDay)}` },
              ]),
          { label: 'Spending money each month', value: `${fmt(p.impact.allowance.before)} → ${fmt(p.impact.allowance.after)}`, warn: p.impact.allowance.after < 0 },
        ],
      }
    case 'add_goal':
      return {
        label: 'Your goals',
        title: `Start a goal for ${p.title}?`,
        rows: [
          { label: 'For', value: kindInfo(p.goalKind).label },
          { label: 'You need', value: fmt(p.target) },
          { label: 'Put aside', value: p.amount > 0 ? `${fmt(p.amount)} a ${p.cadence}` : 'Sunday leftovers' },
          ...(p.readyBy ? [{ label: 'Ready by', value: `${monthName(p.readyBy)} ${p.readyBy.slice(0, 4)}` }] : []),
          ...(p.impact.allowance.after !== p.impact.allowance.before
            ? [{ label: 'Spending money each month', value: `${fmt(p.impact.allowance.before)} → ${fmt(p.impact.allowance.after)}`, warn: p.impact.allowance.after < 0 }]
            : []),
        ],
        note: 'Monelle doesn’t move money. Each time, move it to your savings in your bank app, then open the goal and tap I put money aside.',
      }
  }
}

/**
 * The changes Confirm saves, and the toast to show. A string means it can't be
 * saved any more (the thing it was for was deleted): show the card as failed.
 */
export function cardOps(d: HouseholdData, p: Proposal, today: IsoDate): { ops: Op[]; message: string } | string {
  switch (p.kind) {
    case 'add_spending': {
      const c = d.categories.find((x) => x.id === p.categoryId)
      if (!c || c.bucket === 'fixed') return 'missing'
      return {
        ops: [{ kind: 'insert', list: 'transactions', row: { id: crypto.randomUUID(), category_id: p.categoryId, amount: p.amount, spent_on: p.date, note: p.note || null, source: 'mona' } }],
        message: `Added ${fmt(p.amount)} for ${p.categoryName}`,
      }
    }
    case 'set_budget': {
      if (!d.categories.some((x) => x.id === p.categoryId)) return 'missing'
      return { ops: [{ kind: 'update', list: 'categories', id: p.categoryId, patch: { monthly_limit: p.to } }], message: `${p.categoryName} set to ${fmt(p.to)}` }
    }
    case 'record_support': {
      const ops = recordSupportOps(d, { incomeSourceId: p.incomeSourceId, month: p.month, status: p.supportStatus, amount: p.amount, receivedOn: p.receivedOn })
      return typeof ops === 'string' ? ops : { ops, message: `${monthName(p.month)}’s payment recorded` }
    }
    case 'add_to_goal': {
      if (!d.goals.some((g) => g.id === p.goalId)) return 'missing'
      return { ops: putAsideOps(d, { goalId: p.goalId, isCushion: p.isCushion, amount: p.amount, date: p.date, source: 'manual' }), message: `Added ${fmt(p.amount)} to ${p.goalTitle}` }
    }
    case 'add_child_cost':
      return {
        ops: [
          {
            kind: 'insert',
            list: 'childCosts',
            row: {
              id: crypto.randomUUID(),
              name: p.what,
              amount: p.amount,
              her_share_pct: p.herSharePct,
              paid_by: p.paidBy,
              settled: false,
              incurred_on: p.date,
              kind: p.costKind === 'payment' ? 'repayment' : 'cost',
            },
          },
        ],
        message: p.costKind === 'payment' ? 'Payment recorded' : 'Cost added',
      }
    case 'arrangement_paid': {
      if (!d.arrangements.some((a) => a.id === p.arrangementId)) return 'missing'
      return { ops: markArrangementPaidOps(d, p.arrangementId, today), message: `${p.title} marked paid` }
    }
    case 'bank_include': {
      const item = d.bankItems.find((i) => i.id === p.itemId && i.status === 'review')
      const ops = item ? includeOps(d, item, p.categoryId) : null
      return ops ? { ops, message: `Added ${fmt(p.amount)} for ${p.categoryName}` } : 'missing'
    }
    case 'bank_skip': {
      const item = d.bankItems.find((i) => i.id === p.itemId && i.status === 'review')
      if (!item) return 'missing'
      const rule = p.alwaysVendor ? alwaysSkipOps(d, item) : null
      return { ops: [...skipOps(item), ...(rule?.ops ?? [])], message: rule ? `${rule.name} will always be skipped` : 'Skipped' }
    }
    case 'update_balance': {
      const list = p.target === 'account' ? d.accounts : d.debts
      if (!list.some((x) => x.id === p.targetId)) return 'missing'
      const patch = { balance: p.to, updated_at: new Date().toISOString() }
      return {
        ops: [p.target === 'account' ? { kind: 'update', list: 'accounts', id: p.targetId, patch } : { kind: 'update', list: 'debts', id: p.targetId, patch }],
        message: `${p.name} updated`,
      }
    }
    case 'add_bill': {
      const order = Math.max(0, ...d.categories.filter((x) => x.bucket === 'fixed').map((x) => x.sort_order)) + 1
      return {
        ops: [{ kind: 'insert', list: 'categories', row: { id: crypto.randomUUID(), name: p.name, bucket: 'fixed', owner: 'mine', sort_order: order, monthly_limit: p.monthly ?? p.amount, due_day: p.dueDay, day_checked: !p.dayNotSure, ...(p.everyMonths ? { every_months: p.everyMonths, bill_amount: p.amount, next_due_on: p.nextDueOn ?? null } : {}) } }],
        message: `${p.name} added`,
      }
    }
    case 'add_goal':
      return {
        ops: [
          {
            kind: 'insert',
            list: 'goals',
            row: {
              id: crypto.randomUUID(),
              title: p.title,
              kind: p.goalKind,
              is_emergency_fund: false,
              target_amount: p.target,
              current_amount: 0,
              monthly_contribution: p.monthly,
              cadence: p.cadence,
              sunday_leftovers: p.amount === 0,
            },
          },
        ],
        message: 'Goal added',
      }
  }
}
