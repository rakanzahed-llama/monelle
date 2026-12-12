import { useSheets, type FormValues } from './Sheets'
import { PeachAsk } from './PeachAsk'
import { debtsWithoutPayment } from '~/lib/finance'
import { debtPaymentOps } from '~/lib/debts'
import { toHousehold, useChange, type HouseholdData } from '~/lib/household'

/** Asks what she pays each month on debts where she left it empty: until then, spending money looks too high. */
export function CheckDebts({ data }: { data: HouseholdData }) {
  const { openForm } = useSheets()
  const { change } = useChange()
  const items = debtsWithoutPayment(toHousehold(data).debts)
  if (!items.length) return null
  const open = () =>
    openForm({
      title: 'What do you pay each month?',
      sub: 'Your latest statement shows it, often as “minimum payment”. Put 0 if you don’t pay anything. Leave it empty if you’re not sure yet.',
      fields: items.map((x) => ({ key: x.id, label: x.name, type: 'number' as const, optional: true })),
      onSave: (v: FormValues) => {
        const ops = debtPaymentOps(items, v)
        if (ops.length) change(ops, { message: 'Saved' })
      },
    })
  return (
    <PeachAsk testId="check-debts" icon="payments" title={items.length === 1 ? `What do you pay each month on ${items[0]!.name}?` : 'What do you pay each month on your debts?'} button="Add what I pay" onClick={open}>
      It isn’t in your plan yet, so your spending money may look higher than it really is.
    </PeachAsk>
  )
}
