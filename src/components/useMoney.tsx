import { useMemo } from 'react'
import { emergencyFund, monthSpending, position, type Household } from '~/lib/finance'
import { todayIso } from '~/lib/dates'
import { toHousehold, useHousehold, type HouseholdData } from '~/lib/household'

export { PageLoading } from './PageLoading'

export interface MoneyView {
  data: HouseholdData
  h: Household
  today: string
  spending: ReturnType<typeof monthSpending>
  position: ReturnType<typeof position>
  ef: ReturnType<typeof emergencyFund>
}

/** Her data plus the finance.ts figures every page uses. Null until loaded. */
export function useMoney(): { view: MoneyView | null; error: boolean } {
  const q = useHousehold()
  const view = useMemo(() => {
    if (!q.data) return null
    const h = toHousehold(q.data)
    const today = todayIso()
    return { data: q.data, h, today, spending: monthSpending(h, today), position: position(h), ef: emergencyFund(h) }
  }, [q.data])
  return { view, error: q.isError }
}
