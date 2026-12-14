/**
 * What a trusted helper sees: only the sections she shared, read-only. Every query
 * names her user id, and the database (helper_can_read) decides what comes back, so a
 * section she didn't share, or a helper she removed, simply returns nothing.
 */
import { monthEnd, monthStart, type IsoDate } from './finance'
import type { HouseholdData, Row } from './household-data'
import type { Supabase } from './supabase/client'

export interface Share {
  id: string
  ownerId: string
  ownerName: string
  sections: string[]
}

export async function listShares(db: Supabase, helperId: string): Promise<Share[]> {
  const { data, error } = await db.from('helpers').select('id, user_id, owner_name, sections').eq('helper_user_id', helperId).order('accepted_at')
  if (error) throw error
  return data.map((h) => ({ id: h.id, ownerId: h.user_id, ownerName: h.owner_name || 'Someone', sections: h.sections }))
}

/** Her shared data, in the HouseholdData shape (unshared parts are empty), plus her documents if shared. */
export interface SharedData {
  household: HouseholdData
  documents: Row<'documents'>[]
}

const empty = <T,>(): Promise<{ data: T[]; error: null }> => Promise.resolve({ data: [], error: null })

export async function fetchShared(db: Supabase, share: Share, today: IsoDate): Promise<SharedData> {
  const has = (s: string) => share.sections.includes(s)
  const owner = share.ownerId
  const month = monthStart(today)
  const ok = <T,>(r: { data: T[] | null; error: { message: string; code?: string } | null }): T[] => {
    if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code })
    return r.data ?? []
  }
  const [income, receipts, categories, goals, transactions, accounts, debts, arrangements, arrangementPayments, childCosts, documents, contributions] = await Promise.all([
    has('budget') || has('support') ? db.from('income_sources').select('*').eq('user_id', owner).order('created_at') : empty<Row<'income_sources'>>(),
    has('support') ? db.from('support_receipts').select('*').eq('user_id', owner).order('month') : empty<Row<'support_receipts'>>(),
    has('budget') ? db.from('budget_categories').select('*').eq('user_id', owner).eq('archived', false).order('sort_order') : empty<Row<'budget_categories'>>(),
    has('budget') ? db.from('savings_goals').select('*').eq('user_id', owner).order('created_at') : empty<Row<'savings_goals'>>(),
    has('budget') ? db.from('transactions').select('*').eq('user_id', owner).gte('spent_on', month).lte('spent_on', monthEnd(today)) : empty<Row<'transactions'>>(),
    has('accounts') ? db.from('financial_accounts').select('*').eq('user_id', owner).order('updated_at') : empty<Row<'financial_accounts'>>(),
    has('accounts') ? db.from('debts').select('*').eq('user_id', owner).order('updated_at') : empty<Row<'debts'>>(),
    has('arrangements') ? db.from('arrangements').select('*').eq('user_id', owner).order('created_at') : empty<Row<'arrangements'>>(),
    has('arrangements') ? db.from('arrangement_payments').select('*').eq('user_id', owner).order('month') : empty<Row<'arrangement_payments'>>(),
    has('child_costs') ? db.from('shared_child_costs').select('*').eq('user_id', owner).order('incurred_on') : empty<Row<'shared_child_costs'>>(),
    has('documents') ? db.from('documents').select('*').eq('user_id', owner).order('created_at', { ascending: false }) : empty<Row<'documents'>>(),
    has('budget') ? db.from('goal_contributions').select('*').eq('user_id', owner).order('contributed_on') : empty<Row<'goal_contributions'>>(),
  ])
  const household = {
    month,
    // Helpers never see her profile; only the name she was invited under.
    profile: { user_id: owner, first_name: share.ownerName } as Row<'profiles'>,
    income: ok(income),
    categories: ok(categories),
    accounts: ok(accounts),
    debts: ok(debts),
    transactions: ok(transactions),
    goals: ok(goals),
    contributions: ok(contributions),
    recentTransactions: [],
    checklistDone: [],
    childCosts: ok(childCosts),
    receipts: ok(receipts),
    arrangements: ok(arrangements),
    arrangementPayments: ok(arrangementPayments),
    bigSums: [],
    bankItems: [],
    bankRules: [],
    reviewCount: 0,
  } satisfies HouseholdData
  return { household, documents: ok(documents) }
}
