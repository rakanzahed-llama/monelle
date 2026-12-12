import { Link } from '@tanstack/react-router'
import { Icon } from '~/components/Icon'
import { btn } from '~/components/ui'
import { daysBetween, supportStatusFor, supportSummary, type IsoDate, type SupportEntry, type SupportEntryStatus } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { ordinal, shortDate } from '~/lib/dates'
import { useChange, type HouseholdData } from '~/lib/household'
import { toSupportRecords, toSupportSources } from '~/lib/household-data'
import { recordSupportOps } from '~/lib/support-actions'

const monthShort = (iso: IsoDate) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'short' })
const monthLong = (iso: IsoDate) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'long' })

/** Each month as a small dot: what it looks like and what a screen reader says. */
const DOT: Record<SupportEntryStatus, { cls: string; icon: 'check' | 'close' | null; text: string; says: string }> = {
  received: { cls: 'bg-sage text-on-sage', icon: 'check', text: '', says: 'arrived' },
  late: { cls: 'bg-sage-bg text-sage-dark', icon: 'check', text: '', says: 'arrived late' },
  partial: { cls: 'bg-peach-2 text-amber', icon: null, text: '½', says: 'part arrived' },
  missed: { cls: 'bg-rose-bg text-rose', icon: 'close', text: '', says: 'didn’t come' },
  unmarked: { cls: 'border-2 border-dashed border-sand text-soft', icon: null, text: '?', says: 'not recorded yet' },
  due: { cls: 'border-2 border-track text-soft', icon: null, text: '', says: 'not due yet' },
}

const WAITING = { cls: 'border-2 border-peach-bar bg-card text-amber', icon: null, text: '…', says: 'not here yet' }

/** This month in one plain sentence. */
function thisMonth(e: SupportEntry, today: IsoDate): string {
  const m = monthLong(e.month)
  switch (e.status) {
    case 'received':
    case 'late':
      return `${m}’s ${fmt(e.received)} arrived${e.receivedOn ? ` on ${shortDate(e.receivedOn)}` : ''}.`
    case 'partial':
      return `Only part of ${m}’s payment arrived: ${fmt(e.received)} of ${fmt(e.expected)}.`
    case 'missed':
      return `${m}’s payment didn’t come.`
    case 'unmarked':
      return `${m}’s ${fmt(e.expected)} hasn’t come yet. It was due on the ${ordinal(Number(e.dueDate.slice(8)))}.`
    case 'due': {
      if (!e.dayChecked) return `${m}’s ${fmt(e.expected)} isn’t marked as arrived yet.`
      const days = daysBetween(today, e.dueDate)
      return `${fmt(e.expected)} is due ${days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `on the ${ordinal(Number(e.dueDate.slice(8)))}, in ${days} days`}.`
    }
  }
}

/** Home's child support tracker: the last six months at a glance, this month, and what's still owed. */
export function SupportCard({ data, today }: { data: HouseholdData; today: IsoDate }) {
  const { change } = useChange()
  const sources = toSupportSources(data)
  if (!sources.length) return null
  const records = toSupportRecords(data)

  return (
    <>
      {sources.map((s) => {
        const sum = supportSummary(s, records, today)
        const recent = sum.entries.slice(-6)
        const now = sum.entries[sum.entries.length - 1]!
        const waiting = now.status === 'unmarked'
        const earlierUnmarked = sum.entries.slice(0, -1).filter((e) => e.status === 'unmarked').length
        const arrived = () => {
          const ops = recordSupportOps(data, { incomeSourceId: s.id, month: now.month, status: supportStatusFor(now.expected, now.expected, today, now.dueDate, now.dayChecked), amount: now.expected, receivedOn: today })
          if (typeof ops !== 'string') change(ops, { message: 'Marked as received' })
        }
        return (
          <section key={s.id} aria-label={s.name} data-testid="support-card" className={`rounded-[22px] px-[18px] py-4 ${waiting ? 'bg-peach' : 'bg-card shadow-card'}`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className={`text-[13px] font-bold tracking-[0.03em] uppercase ${waiting ? 'text-amber' : 'text-soft'}`} style={{ fontFamily: 'inherit' }}>
                {s.name}
              </h2>
              <Link to="/child-support" className={`inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold ${waiting ? 'text-amber' : ''}`}>
                See all
                <Icon name="chevron" size={14} strokeWidth={2} />
              </Link>
            </div>

            <ol className="mt-1 flex justify-between gap-1.5" aria-label="The last few months">
              {recent.map((e) => {
                // This month, past its due date with nothing recorded: waiting, not "not recorded".
                const d = e.month === now.month && waiting ? WAITING : DOT[e.status]
                return (
                  <li key={e.month} className="flex min-w-0 flex-1 flex-col items-center gap-1" aria-label={`${monthLong(e.month)}: ${d.says}`}>
                    <span aria-hidden="true" className={`grid size-9 place-items-center rounded-full text-[15px] font-bold ${d.cls}`}>
                      {d.icon ? <Icon name={d.icon} size={16} strokeWidth={2.4} /> : d.text}
                    </span>
                    <span aria-hidden="true" className={`text-[13px] ${e.month === now.month ? 'font-bold text-ink' : 'text-soft'}`}>
                      {monthShort(e.month)}
                    </span>
                  </li>
                )
              })}
            </ol>

            <p className={`mt-3 text-base font-semibold ${waiting ? 'text-[light-dark(#4a3326,var(--ink))]' : ''}`} data-testid="support-now">
              {thisMonth(now, today)}
            </p>
            <p className={`mt-0.5 text-[15px] ${waiting ? 'text-[light-dark(#5a3a26,var(--ink))]' : 'text-soft'}`} data-testid="support-owed">
              {sum.arrears > 0 ? (
                <>
                  Still owed to you: <b className="font-semibold text-rose">{fmt(sum.arrears)}</b>.
                </>
              ) : (
                'Nothing is owed to you from the months you’ve recorded.'
              )}
              {earlierUnmarked > 0 && ` ${earlierUnmarked} earlier month${earlierUnmarked === 1 ? ' isn’t' : 's aren’t'} recorded yet.`}
            </p>

            {!now.dayChecked && now.status === 'due' && (
              <button type="button" className={btn('ghost', 'sm', 'mt-3')} onClick={arrived}>
                It’s arrived
              </button>
            )}

            {waiting && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" className={btn('solid', 'sm', 'px-2')} onClick={arrived}>
                  It’s arrived
                </button>
                <Link to="/ask" state={{ ask: 'My support payment hasn’t arrived this month. What should I do?' }} className={btn('plain', 'sm', 'px-2 !text-amber shadow-none')}>
                  Ask what to do
                </Link>
              </div>
            )}
          </section>
        )
      })}
    </>
  )
}
