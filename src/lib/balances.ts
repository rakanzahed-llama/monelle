/**
 * How old a balance is. Monelle only knows what she typed in, so an old figure is shown
 * with its age, and she is asked now and then whether it's still right (rule 19).
 */
import { daysBetween, roundMoney, type IsoDate } from './finance'
import type { HouseholdData, Row } from './household-data'
import type { Op } from './household'

/** Money that moves every week goes out of date quickly; a home or a pension doesn't. */
const OLD_AFTER_DAYS = 35
const SLOW_OLD_AFTER_DAYS = 183
/** From this age, the row says when it was last checked. */
const SAY_AFTER_DAYS = 30

export const daysOld = (updatedAt: string, today: IsoDate): number => (/^\d{4}-\d{2}-\d{2}/.test(updatedAt) ? Math.max(0, daysBetween(updatedAt.slice(0, 10), today)) : 0)

/** "3 weeks ago", "5 months ago" */
export function agoWords(days: number): string {
  if (days < 1) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`
  const months = Math.floor(days / 30.4)
  return months < 24 ? `${months} months ago` : `${Math.floor(months / 12)} years ago`
}

/** "Checked 3 months ago", or null while it's recent. */
export function checkedWords(updatedAt: string, today: IsoDate): string | null {
  const days = daysOld(updatedAt, today)
  return days >= SAY_AFTER_DAYS ? `Checked ${agoWords(days)}` : null
}

export interface OldBalance {
  key: string
  kind: 'account' | 'debt'
  id: string
  name: string
  type: string | null
  balance: number
  days: number
}

const everyday = (a: Row<'financial_accounts'>) => a.account_type === 'checking' || a.account_type === 'savings'

/** Her own and joint amounts that are probably out of date, oldest first. `only`: the ones a screen works from. */
export function oldBalances(d: Pick<HouseholdData, 'accounts' | 'debts'>, today: IsoDate, only: 'all' | 'checking' | 'spendable' = 'all'): OldBalance[] {
  const accounts = d.accounts
    .filter((a) => (only === 'all' ? a.owner !== 'former_partner' : a.owner === 'mine' && (a.account_type === 'checking' || (only === 'spendable' && a.account_type === 'savings'))))
    .filter((a) => daysOld(a.updated_at, today) >= (everyday(a) ? OLD_AFTER_DAYS : SLOW_OLD_AFTER_DAYS))
    .map((a) => ({ key: `a_${a.id}`, kind: 'account' as const, id: a.id, name: a.name, type: a.account_type, balance: a.balance, days: daysOld(a.updated_at, today) }))
  const debts =
    only === 'all'
      ? d.debts
          .filter((x) => x.owner !== 'former_partner' && x.balance > 0 && daysOld(x.updated_at, today) >= OLD_AFTER_DAYS)
          .map((x) => ({ key: `d_${x.id}`, kind: 'debt' as const, id: x.id, name: x.name, type: null, balance: x.balance, days: daysOld(x.updated_at, today) }))
      : []
  return [...accounts, ...debts].sort((a, b) => b.days - a.days)
}

/** Saves the amounts she looked at. One she left as it was still counts as checked; an empty box is left alone. */
export function checkBalancesOps(items: readonly OldBalance[], v: Record<string, unknown>, nowIso: string): Op[] {
  return items.flatMap((x): Op[] => {
    const n = v[x.key]
    if (typeof n !== 'number' || !Number.isFinite(n)) return []
    const patch = { balance: x.kind === 'debt' ? Math.max(0, roundMoney(n)) : roundMoney(n), updated_at: nowIso }
    return [x.kind === 'debt' ? { kind: 'update', list: 'debts', id: x.id, patch } : { kind: 'update', list: 'accounts', id: x.id, patch }]
  })
}
