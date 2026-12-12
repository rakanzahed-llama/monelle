import { Link } from '@tanstack/react-router'
import { Icon } from '~/components/Icon'
import { hasFormerPartner } from '~/lib/kids'
import { bigSumExamples, KIND_ACCOUNT, KIND_SHORT, bigSumView, nextBigSumStep } from '~/lib/big-sum'
import { addDays, type IsoDate } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import type { HouseholdData } from '~/lib/household'

/** Home shows the plan for a year after the money arrives, while there's a step left. */
const HOME_DAYS = 365

/**
 * A link to her plan for a big sum, with its next step.
 * - `home`: only the newest sum with a step left, from the last year. Nothing otherwise.
 * - `path` and `money`: every sum; with none, an invitation to add one.
 */
export function BigSumCard({ data, today, where }: { data: HouseholdData; today: IsoDate; where: 'home' | 'path' | 'money' }) {
  const rows = [...data.bigSums].reverse()
  const items = rows.map((row) => ({ row, v: bigSumView(data, row) })).map((x) => ({ ...x, next: nextBigSumStep(x.v) }))
  const shown = where === 'home' ? items.filter((x) => x.next && x.row.received_on >= addDays(today, -HOME_DAYS)).slice(0, 1) : items

  if (!shown.length) {
    if (where === 'home') return null
    return (
      <Link to="/big-sum" search={{ add: true }} className="flex min-h-14 items-center gap-3.5 rounded-[22px] bg-card px-4 py-3.5 text-ink no-underline shadow-card" data-testid="big-sum-card">
        <span className="grid size-11 flex-none place-items-center rounded-full bg-warm text-soft" aria-hidden="true">
          <Icon name="sprout" size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">I received a big sum</span>
          <span className="block text-sm text-soft">{bigSumExamples(hasFormerPartner(data))}. Get steps for what to do with it, in a safe order.</span>
        </span>
        <Icon name="chevron" size={16} strokeWidth={2} />
      </Link>
    )
  }

  return (
    <>
      {shown.map(({ row, v, next }) => (
        <Link key={row.id} to="/big-sum" search={{ id: row.id }} className={`flex min-h-14 items-center gap-3.5 rounded-[22px] px-4 py-3.5 text-ink no-underline ${where === 'home' ? 'bg-peach' : 'bg-card shadow-card'}`} data-testid="big-sum-card">
          <span className={`grid size-11 flex-none place-items-center rounded-full ${where === 'home' ? 'bg-card text-amber' : 'bg-warm text-soft'}`} aria-hidden="true">
            <Icon name="sprout" size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold">
              {where === 'home' ? `Your plan for your ${KIND_SHORT[v.sum.kind]}` : `${KIND_ACCOUNT[v.sum.kind]} · ${fmt(v.sum.amount)}`}
            </span>
            <span className={`block text-[15px] ${where === 'home' ? 'text-amber' : 'text-soft'}`}>
              {next ? (
                <>
                  Next: {next.title.charAt(0).toLowerCase() + next.title.slice(1)}
                  {next.kind === 'step' ? (
                    <>
                      {' '}
                      (<b className="font-semibold">{fmt(next.step.amount)}</b>)
                    </>
                  ) : null}
                </>
              ) : (
                'Every step is done. You built that.'
              )}
            </span>
          </span>
          <span className={where === 'home' ? 'text-amber' : ''}>
            <Icon name="chevron" size={16} strokeWidth={2} />
          </span>
        </Link>
      ))}
    </>
  )
}
