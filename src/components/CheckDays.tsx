import { useSyncExternalStore } from 'react'
import { useSheets, type FormValues } from './Sheets'
import { PeachAsk } from './PeachAsk'
import { DAY_OPTIONS, checkDaysOps, daysToCheck } from '~/lib/days'
import { useChange, type HouseholdData } from '~/lib/household'

/** This device remembers that she has been through the days once, so Home stops asking. No money details. */
const ASKED_KEY = 'mona:days-asked'
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}
function asked(): boolean {
  try {
    return localStorage.getItem(ASKED_KEY) === '1'
  } catch {
    return false
  }
}
function setAsked() {
  try {
    localStorage.setItem(ASKED_KEY, '1')
  } catch {
    // storage blocked: she may be asked again
  }
  listeners.forEach((f) => f())
}

/**
 * Asks for the pay days and bill days setup had to guess. Shown on Home (until she has
 * been through it once), My month, Plan ahead and the support record (support days only).
 * Nothing when every day is known.
 */
export function CheckDays({ data, where }: { data: HouseholdData; where: 'home' | 'budget' | 'plan' | 'support' }) {
  const { openForm } = useSheets()
  const { change } = useChange()
  const seen = useSyncExternalStore(subscribe, asked, () => true)
  const items = daysToCheck(data).filter((x) => where !== 'support' || x.support)
  const onlySupport = items.every((x) => x.support)
  const pay = items.some((x) => x.kind === 'income')
  const bills = items.some((x) => x.kind === 'bill')
  if (!items.length || (where === 'home' && seen)) return null

  const open = () =>
    openForm({
      title: 'Check your days',
      sub: onlySupport ? 'Your court order or written agreement may say. Leave it if you don’t know yet.' : 'Your bank app or a recent bill shows these. Leave any you don’t know yet.',
      fields: items.map((x) =>
        x.needsDate
          ? { key: x.key, label: x.kind === 'income' ? `${x.name}: your next pay day` : `${x.name}: the next date it’s due`, type: 'date' as const }
          : { key: x.key, label: x.support ? `${x.name}: which day is it due?` : x.kind === 'income' ? `${x.name}: which day does it arrive?` : `${x.name}: which day is it due?`, type: 'select' as const, value: '', options: DAY_OPTIONS },
      ),
      onSave: (v: FormValues) => {
        setAsked()
        const ops = checkDaysOps(items, v)
        if (ops.length) change(ops, { message: 'Days saved' })
      },
    })

  const title = onlySupport ? 'Which day is your support payment due?' : pay && bills ? 'When are you paid, and when are your bills due?' : pay ? 'When are you paid?' : 'When are your bills due?'
  return (
    <PeachAsk testId="check-days" icon="month" title={title} button={onlySupport ? 'Add the day' : 'Check the days'} onClick={open}>
      {onlySupport
        ? 'Until you add the day, Monelle can’t tell you when a payment is late.'
        : `${items.length === 1 ? 'Monelle guessed one day' : `Monelle guessed ${items.length} days`}${where === 'plan' ? ', so the weeks below may be off' : ''}. Checking takes about a minute.`}
    </PeachAsk>
  )
}
