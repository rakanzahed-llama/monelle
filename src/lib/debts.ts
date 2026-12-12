import { roundMoney } from './finance'
import type { Op } from './household'

/** Saves what she pays each month on each debt. An empty box stays "not checked"; 0 means she pays nothing. */
export function debtPaymentOps(items: readonly { id: string }[], v: Record<string, unknown>): Op[] {
  return items.flatMap((x): Op[] => {
    const n = v[x.id]
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return []
    return [{ kind: 'update', list: 'debts', id: x.id, patch: { minimum_payment: roundMoney(n), payment_checked: true } }]
  })
}
