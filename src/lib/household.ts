/**
 * Her household data: one cached query for everything the core pages need, and
 * one mutation path that updates the cache straight away (optimistic), saves to
 * Supabase, rolls back on failure and can undo.
 *
 * Money figures are never computed here: `toHousehold` hands rows to finance.ts.
 */
import { useCallback, useReducer } from 'react'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { alreadyDecided, saveProblem } from './failures'
import { useRouteContext } from '@tanstack/react-router'
import { useToast } from '~/components/Toast'
import { getDemoData, setDemoData } from './demo'
import { minimumDebtPayments } from './finance'
import { saveOps, type CardRef } from './save-ops'
import { getBrowserSupabase } from './supabase/client'
import { withTimeLimit } from './time-limit'
import { fetchHousehold, householdKey, toHousehold, type HouseholdData, type ListKey, type ListRow, type Row } from './household-data'

export { fetchHousehold, householdKey, toHousehold, type HouseholdData, type ListKey, type Row }

export function useUserId(): string {
  return useRouteContext({ from: '/_app' }).user.id
}

/** True when looking around with the example household. Nothing is saved to the database. */
export function useIsDemo(): boolean {
  return useRouteContext({ from: '/_app' }).user.demo
}

/** Discreet mode is on for her (never in the demo): nothing on screen should name Monelle at a glance. */
export function useDiscreet(): boolean {
  const demo = useIsDemo()
  const on = !!useHousehold().data?.profile.discreet_mode
  return !demo && on
}

export function useHousehold() {
  const userId = useUserId()
  const demo = useIsDemo()
  return useQuery({
    queryKey: householdKey(userId),
    queryFn: () => (demo ? structuredClone(getDemoData()) : withTimeLimit(fetchHousehold(getBrowserSupabase(), userId))),
  })
}

// ---------------------------------------------------------------- operations

export type Op =
  | { [K in ListKey]: { kind: 'insert'; list: K; row: Partial<ListRow<K>> & { id: string } } }[ListKey]
  | { [K in ListKey]: { kind: 'update'; list: K; id: string; patch: Partial<ListRow<K>> } }[ListKey]
  | { kind: 'delete'; list: ListKey; id: string }
  /** Insert-or-replace whole rows, in one request. */
  | { [K in ListKey]: { kind: 'put'; list: K; rows: (Partial<ListRow<K>> & { id: string })[] } }[ListKey]
  /** Delete several rows in one request. */
  | { kind: 'remove'; list: ListKey; ids: string[] }
  | { kind: 'profile'; patch: Partial<Row<'profiles'>> }

const nowIso = () => new Date().toISOString()

/** Column defaults, so an optimistic row looks like the one the database will return. */
function withDefaults(list: ListKey, userId: string, row: Record<string, unknown>): Record<string, unknown> {
  const base: Record<ListKey, Record<string, unknown>> = {
    income: { frequency: 'monthly', pay_day: 1, owner: 'mine', is_support: false, support_since: null, pay_amount: null, next_pay_on: null, day_checked: true, created_at: nowIso() },
    categories: { monthly_limit: 0, due_day: null, day_checked: true, every_months: 1, bill_amount: null, next_due_on: null, owner: 'mine', split_pct: null, sort_order: 0, archived: false, system_key: null, created_at: nowIso() },
    accounts: { institution: null, balance: 0, owner: 'mine', updated_at: nowIso() },
    debts: { lender: null, balance: 0, interest_rate: null, minimum_payment: 0, payment_checked: true, owner: 'mine', note: null, updated_at: nowIso() },
    transactions: { note: null, payment_method: null, source: 'manual', created_at: nowIso() },
    goals: { is_emergency_fund: false, target_amount: null, current_amount: 0, monthly_contribution: 0, kind: 'other', cadence: 'month', sunday_leftovers: false, created_at: nowIso() },
    contributions: { source: 'manual', created_at: nowIso() },
    childCosts: { her_share_pct: 50, settled: false, kind: 'cost', note: null },
    receipts: { received_on: null, amount: null, status: 'received', expected_amount: null, note: null, bank_item_id: null, created_at: nowIso() },
    arrangements: { payer: 'former_partner', her_share_pct: 50, category_id: null, debt_id: null, notes: null, created_at: nowIso() },
    arrangementPayments: { paid_on: null, created_at: nowIso() },
    bigSums: { kind: 'other', account_id: null, extra_months: 3, tax_set_aside: null, done: [], created_at: nowIso() },
    bankItems: {
      connection_id: null,
      external_id: null,
      account_name: null,
      status: 'review',
      suggested_category_id: null,
      suggest_skip: false,
      reason: null,
      skipped_by_rule: false,
      auto_included: false,
      transaction_id: null,
      created_at: nowIso(),
    },
    bankRules: { category_id: null, learned: false, created_at: nowIso() },
  }
  return { ...base[list], ...row, user_id: userId }
}

function sortTransactions(rows: Row<'transactions'>[]) {
  return [...rows].sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at))
}

export function applyOps(d: HouseholdData, ops: readonly Op[], userId: string): HouseholdData {
  let next = { ...d }
  for (const op of ops) {
    if (op.kind === 'profile') {
      next = { ...next, profile: { ...next.profile, ...op.patch } }
      continue
    }
    const rows = next[op.list] as unknown as Record<string, unknown>[]
    let out: Record<string, unknown>[]
    if (op.kind === 'insert') out = [...rows, withDefaults(op.list, userId, op.row)]
    else if (op.kind === 'update') out = rows.map((r) => (r.id === op.id ? { ...r, ...op.patch } : r))
    else if (op.kind === 'put') {
      const byId = new Map(op.rows.map((r) => [r.id, r as Record<string, unknown>]))
      out = rows.map((r) => (byId.has(r.id as string) ? { ...r, ...byId.get(r.id as string) } : r))
      const known = new Set(rows.map((r) => r.id))
      for (const r of op.rows) if (!known.has(r.id)) out.push(withDefaults(op.list, userId, r as Record<string, unknown>))
    } else if (op.kind === 'remove') {
      const ids = new Set(op.ids)
      out = rows.filter((r) => !ids.has(r.id as string))
    } else out = rows.filter((r) => r.id !== op.id)
    if (op.list === 'categories') out = out.filter((r) => !r.archived)
    if (op.list === 'transactions') out = sortTransactions(out as unknown as Row<'transactions'>[]) as unknown as Record<string, unknown>[]
    next = { ...next, [op.list]: out }
  }
  return { ...next, reviewCount: next.bankItems.filter((i) => i.status === 'review').length }
}

const strip = (row: Record<string, unknown>) => {
  const r = { ...row }
  delete r.user_id
  return r
}

/** The ops that put things back the way they were before `ops`. */
export function invertOps(before: HouseholdData, ops: readonly Op[]): Op[] {
  const undo: Op[] = []
  for (const op of ops) {
    if (op.kind === 'profile') {
      const prev = Object.fromEntries(Object.keys(op.patch).map((k) => [k, before.profile[k as keyof Row<'profiles'>]]))
      undo.unshift({ kind: 'profile', patch: prev })
      continue
    }
    const list = before[op.list] as unknown as Record<string, unknown>[]
    if (op.kind === 'put') {
      const olds = op.rows.map((r) => list.find((x) => x.id === r.id)).filter((x): x is Record<string, unknown> => !!x)
      const fresh = op.rows.filter((r) => !list.some((x) => x.id === r.id)).map((r) => r.id)
      if (fresh.length) undo.unshift({ kind: 'remove', list: op.list, ids: fresh })
      if (olds.length) undo.unshift({ kind: 'put', list: op.list, rows: olds.map(strip) as never })
      continue
    }
    if (op.kind === 'remove') {
      const olds = list.filter((x) => op.ids.includes(x.id as string))
      if (olds.length) undo.unshift({ kind: 'put', list: op.list, rows: olds.map(strip) as never })
      continue
    }
    const old = list.find((r) => r.id === (op.kind === 'insert' ? op.row.id : op.id))
    if (op.kind === 'insert') undo.unshift({ kind: 'delete', list: op.list, id: op.row.id })
    else if (op.kind === 'delete' && old) {
      const row = { ...old }
      delete row.user_id
      undo.unshift({ kind: 'insert', list: op.list, row: row as never })
    } else if (op.kind === 'update' && old) {
      const prev = Object.fromEntries(Object.keys(op.patch).map((k) => [k, old[k]]))
      undo.unshift({ kind: 'update', list: op.list, id: op.id, patch: prev as never })
    }
  }
  return undo
}

/**
 * Keeps "Minimum debt payments" equal to the minimums on her own debts (onboarding step 8),
 * after a change to her debts. Returns the extra ops, worked out from the state after `ops`.
 */
export function debtMinimumOps(after: HouseholdData): Op[] {
  const total = minimumDebtPayments(toHousehold(after).debts)
  const existing = after.categories.find((c) => c.system_key === 'debt_minimums')
  if (existing) return existing.monthly_limit === total ? [] : [{ kind: 'update', list: 'categories', id: existing.id, patch: { monthly_limit: total } }]
  if (total <= 0) return []
  return [
    {
      kind: 'insert',
      list: 'categories',
      row: { id: crypto.randomUUID(), name: 'Minimum debt payments', bucket: 'fixed', monthly_limit: total, due_day: 22, day_checked: false, owner: 'mine', system_key: 'debt_minimums', sort_order: 0 },
    },
  ]
}

export interface ChangeOptions {
  /** Shown once it has saved. The screen itself changes straight away. */
  message?: string
  /** Offer Undo on the toast (default true when there's a message). */
  undoable?: boolean
  /** The Ask Monelle card it came from, marked in the same save. */
  card?: Pick<CardRef, 'threadId' | 'proposalId'>
  /** Called once it has saved. */
  onSaved?: () => void
  /** Called if the change couldn't be saved (after it has been rolled back). */
  onError?: (error: unknown) => void
  /** Called once Undo has saved. */
  onUndone?: () => void
}

interface Change {
  ops: Op[]
  options?: ChangeOptions
  /** True when this is Undo for an earlier change. */
  undo?: boolean
  /** Her data just before it, to go back to if it can't be saved. */
  before: HouseholdData | undefined
}

/** When to say that a save is slow. Saves are never stopped, because they may still go through. */
const SLOW_SAVE_MS = [5_000, 30_000]

/** One mutation for every change on the core pages. */
export function useChange() {
  const userId = useUserId()
  const demo = useIsDemo()
  const qc = useQueryClient()
  const toast = useToast()
  const key = householdKey(userId)
  /** Changes still being saved, counting the one that's just finishing. */
  const pendingChanges = () => qc.isMutating({ mutationKey: ['change', userId] })

  const m = useMutation({
    // Changes save one at a time, in order, so a quick Undo can't overtake the change it undoes.
    scope: { id: `household-${userId}` },
    mutationKey: ['change', userId],
    mutationFn: async ({ ops, options, undo }: Change) => {
      if (demo) {
        setDemoData(applyOps(getDemoData(), ops, userId))
        return
      }
      // Never "Saved" before it has: if it's slow, say it's still going.
      const slow = SLOW_SAVE_MS.map((ms) => setTimeout(() => toast.show('Still saving. Please keep Monelle open.'), ms))
      try {
        await saveOps(getBrowserSupabase(), ops, userId, options?.card && { ...options.card, status: undo ? 'undone' : 'confirmed' })
      } finally {
        slow.forEach(clearTimeout)
      }
    },
    onSuccess: (_, { ops, options, undo, before }) => {
      if (undo) return options?.onUndone?.()
      options?.onSaved?.()
      if (!options?.message) return
      // She has changed something else since: Undo would look as if it's for that.
      const back = before && options.undoable !== false && pendingChanges() <= 1 ? invertOps(before, ops) : []
      toast.show(options.message, back.length ? () => start({ ops: back, options, undo: true }) : undefined)
    },
    onError: (e, { options, undo, before }) => {
      if (before) qc.setQueryData(key, before)
      if (!alreadyDecided(e)) toast.show(saveProblem(e, undo ? 'undo' : 'save'))
      if (!undo) options?.onError?.(e)
    },
    onSettled: () => {
      // Only after the last one: numbers read while another change is on its way would briefly show the old answer.
      if (pendingChanges() <= 1) return qc.invalidateQueries({ queryKey: key })
    },
  })

  const { mutate } = m
  const { hide } = toast
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  /** The screen changes the moment she taps (a switch must not flick back), then it saves. */
  const start = useCallback(
    (c: Omit<Change, 'before'>) => {
      const queryKey = householdKey(userId)
      void qc.cancelQueries({ queryKey })
      const before = qc.getQueryData<HouseholdData>(queryKey)
      if (before) qc.setQueryData(queryKey, applyOps(before, c.ops, userId))
      // React Query tells the screen a moment later; this draws it now.
      redraw()
      // The last change's Undo goes now. This one's comes once it has saved.
      hide()
      mutate({ ...c, before })
    },
    [qc, userId, mutate, hide],
  )
  /** Apply ops. Changes to debts also keep the minimum-payments bill in step. */
  const change = useCallback(
    (ops: Op[], options?: ChangeOptions) => {
      const before = qc.getQueryData<HouseholdData>(householdKey(userId))
      const all = before && ops.some((o) => o.kind !== 'profile' && o.list === 'debts') ? [...ops, ...debtMinimumOps(applyOps(before, ops, userId))] : ops
      start({ ops: all, options })
    },
    [qc, userId, start],
  )
  return { pending: m.isPending, change }
}

export function clearHousehold(qc: QueryClient) {
  qc.removeQueries({ queryKey: ['household'] })
}
