import { useSyncExternalStore } from 'react'
import { useSheets, type FormValues } from './Sheets'
import { Icon } from './Icon'
import { btn } from './ui'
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
 * been through it once), My month and Plan ahead. Nothing when every day is known.
 */
export function CheckDays({ data, where }: { data: HouseholdData; where: 'home' | 'budget' | 'plan' }) {
  const { openForm } = useSheets()
  const { change } = useChange()
  const seen = useSyncExternalStore(subscribe, asked, () => true)
  const items = daysToCheck(data)
  const pay = items.some((x) => x.kind === 'income')
  const bills = items.some((x) => x.kind === 'bill')
  if (!items.length || (where === 'home' && seen)) return null

  const open = () =>
    openForm({
      title: 'Check your days',
      sub: 'Your bank app or a recent bill shows these. Leave any you don’t know yet.',
      fields: items.map((x) =>
        x.needsDate
          ? { key: x.key, label: `${x.name}: your next pay day`, type: 'date' as const }
          : { key: x.key, label: x.kind === 'income' ? `${x.name}: which day does it arrive?` : `${x.name}: which day is it due?`, type: 'select' as const, value: '', options: DAY_OPTIONS },
      ),
      onSave: (v: FormValues) => {
        setAsked()
        const ops = checkDaysOps(items, v)
        if (ops.length) change(ops, { message: 'Days saved' })
      },
    })

  return (
    <div className="flex gap-3.5 rounded-[22px] bg-peach px-4 py-3.5" data-testid="check-days">
      <span className="grid size-11 flex-none place-items-center rounded-full bg-card text-amber" aria-hidden="true">
        <Icon name="month" size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold text-[light-dark(#4a3326,var(--ink))]">{pay && bills ? 'When are you paid, and when are your bills due?' : pay ? 'When are you paid?' : 'When are your bills due?'}</p>
        <p className="mt-0.5 text-[15px] text-amber">
          {items.length === 1 ? 'Monelle guessed one day' : `Monelle guessed ${items.length} days`}
          {where === 'plan' ? ', so the weeks below may be off' : ''}. Checking takes about a minute.
        </p>
        <button type="button" className={btn('plain', 'sm', 'mt-2.5')} onClick={open}>
          Check the days
        </button>
      </div>
    </div>
  )
}
