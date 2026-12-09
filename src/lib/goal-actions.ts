/**
 * Recording money she put toward a goal. Used by the goal page ("I put money aside")
 * and the Sunday check-in, so both save it the same way. Monelle never moves money:
 * this only notes what she did, or will do, in her bank.
 */
import { sumMoney, type ContributionSource, type IsoDate } from './finance'
import type { HouseholdData } from './household-data'
import type { Op } from './household'

export interface PutAside {
  goalId: string
  isCushion: boolean
  amount: number
  date: IsoDate
  source: ContributionSource
  /** The cushion only: which savings account (marked Mine) it went into. Default: her first one, or a new one. */
  accountId?: string
}

export function putAsideOps(d: HouseholdData, p: PutAside): Op[] {
  const ops: Op[] = []
  if (p.isCushion) {
    // The cushion counts savings accounts marked Mine (rule 9), so the money goes on an account.
    const savings = d.accounts.filter((a) => a.owner === 'mine' && a.account_type === 'savings')
    const acct = p.accountId === 'new' ? undefined : (savings.find((a) => a.id === p.accountId) ?? (p.accountId ? undefined : savings[0]))
    if (acct) ops.push({ kind: 'update', list: 'accounts', id: acct.id, patch: { balance: sumMoney([acct.balance, p.amount]) } })
    else ops.push({ kind: 'insert', list: 'accounts', row: { id: crypto.randomUUID(), name: 'Savings', account_type: 'savings', balance: p.amount, owner: 'mine' } })
  } else {
    const g = d.goals.find((x) => x.id === p.goalId)
    if (g) ops.push({ kind: 'update', list: 'goals', id: g.id, patch: { current_amount: sumMoney([g.current_amount, p.amount]) } })
  }
  ops.push({ kind: 'insert', list: 'contributions', row: { id: crypto.randomUUID(), goal_id: p.goalId, amount: p.amount, contributed_on: p.date, source: p.source } })
  return ops
}
