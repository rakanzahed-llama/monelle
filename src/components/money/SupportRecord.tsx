import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useSheets, type FormValues } from '~/components/Sheets'
import { usePdfExport } from '~/components/usePdfExport'
import { Card, ItemRow, ListCard, Pill, btn, smallLink } from '~/components/ui'
import { daysBetween, monthStart, roundMoney, supportSummary, type IsoDate, type SupportEntry, type SupportEntryStatus, type SupportMatch, type SupportStatus } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { HELP } from '~/lib/field-help'
import { ordinal, shortDate } from '~/lib/dates'
import { useChange, type HouseholdData } from '~/lib/household'
import { toSupportRecords, toSupportSources } from '~/lib/household-data'
import { SUPPORT_STATUS_LABEL } from '~/lib/reports'
import { recordMatchOps, recordSupportOps, supportMatches } from '~/lib/support-actions'
import { DocLink, useLinkedDocs } from './DocLink'

/** The pill on each month (M-Support). */
const PILL: Record<SupportEntryStatus, [string, 'ok' | 'warn' | 'over' | 'quiet']> = {
  received: ['Received', 'ok'],
  partial: ['Part paid', 'warn'],
  late: ['Late', 'quiet'],
  missed: ['Missed', 'over'],
  unmarked: ['Not recorded', 'quiet'],
  due: ['Due soon', 'quiet'],
}
const monthLong = (iso: IsoDate) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
const monthOnly = (iso: IsoDate, today: IsoDate) => (iso.slice(0, 4) === today.slice(0, 4) ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'long' }) : monthLong(iso))
const STATUSES: [SupportStatus, string][] = [
  ['received', 'Received in full, on time'],
  ['late', 'Received in full, but late'],
  ['partial', 'Only part of it arrived'],
  ['missed', 'Nothing arrived'],
]

const DISMISSED_KEY = 'mona_dismissed_deposits'
function readDismissed(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** The month-by-month record for each support payment, with arrears and bank deposits that look like a payment. */
export function SupportRecord({ data, today }: { data: HouseholdData; today: IsoDate }) {
  const sources = toSupportSources(data)
  const { change } = useChange()
  const { openForm } = useSheets()
  const pdf = usePdfExport()
  const [dismissed, setDismissed] = useState<string[]>(readDismissed)
  const [showAll, setShowAll] = useState(false)
  const linked = useLinkedDocs()
  if (!sources.length) return null
  const records = toSupportRecords(data)
  const matches = supportMatches(data, today).filter((m) => !dismissed.includes(m.depositId))

  function dismiss(m: SupportMatch) {
    const next = [...dismissed, m.depositId].slice(-200)
    setDismissed(next)
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next))
    } catch {
      /* storage blocked: it just comes back next time */
    }
  }

  function record(sourceId: string, e: SupportEntry) {
    const source = data.income.find((i) => i.id === sourceId)!
    const existing = data.receipts.find((r) => r.income_source_id === sourceId && r.month === e.month)
    openForm({
      title: `${source.name}, ${monthLong(e.month)}`,
      sub: e.dayChecked ? `${fmt(e.expected)} was due on ${shortDate(e.dueDate)}.` : `${fmt(e.expected)} was expected this month.`,
      fields: [
        { key: 'status', label: 'What happened', type: 'select', value: existing?.status ?? 'received', options: STATUSES, info: HELP.supportWhat },
        { key: 'amount', label: 'Amount that arrived', type: 'number', value: existing?.amount ?? e.expected, hint: 'Leave as is for Nothing arrived.', info: HELP.supportAmount },
        { key: 'on', label: 'Date it arrived', type: 'date', value: existing?.received_on ?? (e.dayChecked ? (today < e.dueDate ? today : e.dueDate) : monthStart(today) === e.month ? today : '') },
        { key: 'note', label: 'Note (optional)', value: existing?.note, placeholder: 'e.g. Paid by bank transfer', maxLength: 200 },
      ],
      onSave: (v: FormValues) => {
        const status = STATUSES.find(([s]) => s === v.status)?.[0] ?? 'received'
        const on = /^\d{4}-\d{2}-\d{2}$/.test(String(v.on)) ? String(v.on) : null
        if (status !== 'missed' && !on) return 'Add the date it arrived.'
        if (on && on > today) return 'The date can’t be in the future.'
        const amount = roundMoney(Number(v.amount) || 0)
        if (status === 'partial' && amount >= e.expected) return `Partial means less than ${fmt(e.expected)}. Choose Received if it all arrived.`
        const ops = recordSupportOps(data, { incomeSourceId: sourceId, month: e.month, status, amount, receivedOn: on, note: String(v.note || '') || null, bankItemId: existing?.bank_item_id ?? null })
        if (typeof ops === 'string') return ops
        change(ops, { message: `${monthLong(e.month)}: ${SUPPORT_STATUS_LABEL[status].toLowerCase()}` })
      },
      onDelete: existing ? () => void change([{ kind: 'delete', list: 'receipts', id: existing.id }], { message: 'Record removed' }) : undefined,
      deleteLabel: 'Clear this month',
    })
  }

  function editSince(sourceId: string, since: IsoDate) {
    openForm({
      title: 'When did payments start?',
      sub: 'Monelle lists one expected payment a month from here.',
      fields: [{ key: 'since', label: 'First month a payment was due', type: 'date', value: since, info: HELP.supportSince }],
      onSave: (v) => {
        const d = String(v.since)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return 'Choose a date.'
        if (d > today) return 'Choose this month or earlier.'
        change([{ kind: 'update', list: 'income', id: sourceId, patch: { support_since: monthStart(d) } }], { message: 'Saved' })
      },
    })
  }

  /** The quiet line under each month. */
  function detail(e: SupportEntry): string {
    if (e.status === 'partial') return `${fmt(e.received)} of ${fmt(e.expected)}${e.receivedOn ? `, on ${shortDate(e.receivedOn)}` : ''}`
    if (e.status === 'late' && e.receivedOn) {
      const days = daysBetween(e.dueDate, e.receivedOn)
      if (!e.dayChecked || days <= 0) return `Paid on ${shortDate(e.receivedOn)}`
      return `Paid ${days} day${days === 1 ? '' : 's'} late`
    }
    if (e.status === 'received' && e.receivedOn) return e.dayChecked && e.receivedOn === e.dueDate ? `Paid on the ${ordinal(Number(e.dueDate.slice(8)))}` : `Paid on ${shortDate(e.receivedOn)}`
    if (e.status === 'missed') return 'Nothing arrived'
    if (e.status === 'unmarked') return `${fmt(e.expected)} was ${e.dayChecked ? `due ${shortDate(e.dueDate)}` : 'expected'}. Tap to record it.`
    if (!e.dayChecked) return `${fmt(e.expected)} expected this month. Tap when it arrives.`
    return `${fmt(e.expected)} due ${shortDate(e.dueDate)}`
  }

  return (
    <>
      {sources.map((s) => {
        const sum = supportSummary(s, records, today)
        const newestFirst = [...sum.entries].reverse()
        const shown = showAll ? newestFirst : newestFirst.slice(0, 6)
        const mine = matches.filter((m) => m.incomeSourceId === s.id)
        return (
          <section key={s.id} data-testid="support-record" aria-label={s.name} className="grid gap-3.5">
            {sources.length > 1 && <h2>{s.name}</h2>}
            <Card>
              <p className="text-base text-soft">Still owed to you</p>
              <p className={`soft text-[44px] leading-[1.1] ${sum.arrears > 0 ? 'text-rose' : ''}`} data-testid="arrears">
                {fmt(sum.arrears)}
              </p>
              <p className="mt-1 text-[15px] text-sage-dark">
                {sum.unmarked > 0
                  ? `${sum.unmarked} past month${sum.unmarked === 1 ? ' isn’t' : 's aren’t'} recorded yet, so ${sum.unmarked === 1 ? 'it isn’t' : 'they aren’t'} counted. Tap ${sum.unmarked === 1 ? 'it' : 'one'} below to record it.`
                  : 'You’ve kept a clear record. That matters.'}
              </p>
              <p className="mt-2 text-sm text-soft">
                {fmt(sum.received)} received since {monthLong(sum.entries[0]!.month)}.{' '}
                <button type="button" className={smallLink} onClick={() => editSince(s.id, sum.entries[0]!.month)}>
                  Change the start
                </button>
              </p>
              {sum.arrears > 0 && (
                <Link to="/ask" state={{ ask: 'My support payments are behind. What are my options?' }} className={btn('ghost', 'sm', 'mt-3')}>
                  What can I do?
                </Link>
              )}
            </Card>

            {mine.map((m) => (
              <div key={m.depositId} className="rounded-[22px] bg-peach px-4 py-3.5">
                <p className="text-[15px] text-[light-dark(#5a3a26,var(--ink))]">
                  <b>
                    {fmt(m.amount)} arrived on {shortDate(m.postedOn)}.
                  </b>{' '}
                  Is this {monthOnly(m.month, today)}’s payment?
                  {m.status === 'partial' ? ` It’s ${fmt(roundMoney(m.expected - m.amount))} short.` : m.status === 'late' ? ' It came a little late.' : ''}
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <button type="button" className={btn('solid', 'sm')} onClick={() => recordMatch(m)}>
                    Yes, record it
                  </button>
                  <button type="button" className={btn('plain', 'sm', '!text-amber shadow-none')} onClick={() => dismiss(m)}>
                    No
                  </button>
                </div>
              </div>
            ))}

            <ListCard>
              {shown.map((e) => {
                const [label, tone] = PILL[e.status]
                const docs = linked('support_receipt_id', data.receipts.find((r) => r.income_source_id === s.id && r.month === e.month)?.id)
                return (
                  <ItemRow
                    key={e.month}
                    onClick={() => record(s.id, e)}
                    label={`Record ${monthLong(e.month)}`}
                    title={monthOnly(e.month, today)}
                    sub={detail(e)}
                    right={<Pill tone={tone}>{label}</Pill>}
                  >
                    {docs.length > 0 && <DocLink docs={docs} />}
                  </ItemRow>
                )
              })}
            </ListCard>
            {sum.entries.length > 6 && (
              <button type="button" className={btn('plain', 'sm', 'justify-self-start')} onClick={() => setShowAll((x) => !x)}>
                {showAll ? 'Show recent months' : `Show all ${sum.entries.length} months`}
              </button>
            )}
            <button type="button" className={btn('plain', 'md', 'w-full')} onClick={() => void pdf.run('support', data, today)} disabled={pdf.busy !== null}>
              {pdf.busy === 'support' ? 'Making PDF…' : 'Payment history (PDF)'}
            </button>
          </section>
        )
      })}
    </>
  )

  function recordMatch(m: SupportMatch) {
    const ops = recordMatchOps(data, m)
    if (typeof ops === 'string') return
    change(ops, { message: `Recorded for ${monthLong(m.month)}` })
  }
}

