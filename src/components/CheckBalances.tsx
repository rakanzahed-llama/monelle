import { useSheets, type FormValues } from './Sheets'
import { PeachAsk } from './PeachAsk'
import { agoWords, checkBalancesOps, oldBalances } from '~/lib/balances'
import { useChange, type HouseholdData } from '~/lib/household'
import type { IsoDate } from '~/lib/finance'

/** Gently asks whether old amounts are still right. Nothing while they're all recent. */
export function CheckBalances({ data, today, only = 'all' }: { data: HouseholdData; today: IsoDate; only?: 'all' | 'checking' | 'spendable' }) {
  const { openForm } = useSheets()
  const { change } = useChange()
  const items = oldBalances(data, today, only)
  if (!items.length) return null
  const oldest = items[0]!
  const open = () =>
    openForm({
      title: 'Check your amounts',
      sub: 'Open your bank app and type what each one says now. If one hasn’t changed, leave it as it is.',
      fields: items.map((x) => ({
        key: x.key,
        label: x.kind === 'debt' ? `${x.name}: how much do you still owe?` : x.type === 'property' ? `${x.name}: what is it worth now, roughly?` : `${x.name}: how much is in it?`,
        type: 'number' as const,
        optional: true,
        value: x.balance,
      })),
      onSave: (v: FormValues) => {
        const ops = checkBalancesOps(items, v, new Date().toISOString())
        if (ops.length) change(ops, { message: 'Amounts checked' })
      },
    })
  return (
    <PeachAsk testId="check-balances" icon="payments" title={items.length === 1 ? `Is ${oldest.name} still right?` : 'Are these amounts still right?'} button={items.length === 1 ? 'Check the amount' : 'Check the amounts'} onClick={open}>
      {items.length === 1 ? `You last checked it ${agoWords(oldest.days)}.` : `${items.length} of them haven’t been checked for a while. The oldest is ${oldest.name}, ${agoWords(oldest.days)}.`}
    </PeachAsk>
  )
}
