import { Link } from '@tanstack/react-router'
import { useSheets, type FormValues } from '~/components/Sheets'
import { Pill, Row, btn } from '~/components/ui'
import { arrangementChecks, roundMoney, type ArrangementState, type IsoDate } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { HELP } from '~/lib/field-help'
import { shortDate } from '~/lib/dates'
import { dateWithYear, everyWords } from '~/lib/days'
import { toHousehold, useChange, type HouseholdData, type Row as DbRow } from '~/lib/household'
import { toArrangementPayments, toArrangements } from '~/lib/household-data'
import { markArrangementPaidOps } from '~/lib/support-actions'
import { DocLink, useLinkedDocs } from './DocLink'
import { KIDS_ITEMS, hasChildren } from '~/lib/kids'

type Arrangement = DbRow<'arrangements'>
const PAYERS: [string, string][] = [
  ['former_partner', 'My former partner pays'],
  ['me', 'I pay'],
  ['split', 'We split it'],
]
/** What shows under each agreement this month, and its pill (M-Shared). */
const STATE: Partial<Record<ArrangementState, [string, string, 'ok' | 'quiet' | 'warn']>> = {
  paid: ['Paid this month', 'All good', 'ok'],
  due: ['Not due yet', 'Waiting', 'quiet'],
  missing: ['No payment shows this month', 'Check', 'warn'],
  not_started: ['Starts later', 'Later', 'quiet'],
}
const payerText = (a: Arrangement) => (a.payer === 'me' ? 'You pay' : a.payer === 'former_partner' ? 'Former partner pays' : `Split, your share ${a.her_share_pct}%`)

/**
 * Who pays for what (M-Shared): every agreement with her former partner, with a flag
 * when a bill the former partner agreed to pay shows no payment. With children,
 * common children's costs she hasn't added yet sit underneath as one-tap starts.
 */
export function Arrangements({ data, today }: { data: HouseholdData; today: IsoDate }) {
  const { change } = useChange()
  const { openForm } = useSheets()
  const checks = arrangementChecks(toHousehold(data), toArrangements(data), toArrangementPayments(data), today)
  const check = (id: string) => checks.find((c) => c.id === id)
  const bills = data.categories.filter((c) => c.bucket === 'fixed')
  const linked = useLinkedDocs()
  const shown = data.arrangements
  const kids = hasChildren(data)
  const have = new Set(shown.map((a) => a.title.trim().toLowerCase()))
  const kidsToAdd = kids ? KIDS_ITEMS.filter((k) => !have.has(k.toLowerCase())) : []
  const childShare = data.profile.child_cost_share_pct ?? 50

  /** Edit an agreement, or add one (optionally starting from a children's cost). */
  function edit(x: Arrangement | null, preset?: string) {
    const link = x?.category_id ? `cat:${x.category_id}` : x?.debt_id ? `debt:${x.debt_id}` : 'none'
    openForm({
      title: x ? 'Edit agreement' : preset ? `Who pays for ${preset.toLowerCase()}?` : 'Add an agreement',
      sub: `${data.profile.situation === 'divorced' ? 'What you agreed about who pays what.' : 'A temporary agreement about who pays what, for example until your divorce or separation is final.'} Linking it to a bill lets Monelle tell you if a payment doesn’t show.`,
      fields: [
        { key: 'title', label: 'What is it?', value: x?.title ?? preset, placeholder: 'e.g. Former partner pays the mortgage', maxLength: 80 },
        { key: 'payer', label: 'Who pays', type: 'select', value: x?.payer ?? (preset ? 'split' : 'former_partner'), options: PAYERS, info: HELP.arrangementPayer },
        { key: 'share', label: 'Your share if you split it (%)', type: 'number', value: x?.her_share_pct ?? (preset ? childShare : 50), info: HELP.arrangementShare },
        {
          key: 'link',
          label: 'Linked bill or debt',
          type: 'select',
          info: HELP.arrangementLink,
          value: link,
          options: [['none', 'Not linked'], ...bills.map((c): [string, string] => [`cat:${c.id}`, `Bill: ${c.name} (${fmt(c.monthly_limit)})`]), ...data.debts.map((d): [string, string] => [`debt:${d.id}`, `Debt: ${d.name}`])],
        },
        { key: 'start', label: 'Started on', type: 'date', value: x?.start_date ?? today, info: HELP.arrangementStart },
        { key: 'notes', label: 'Notes (optional)', type: 'textarea', value: x?.notes, placeholder: 'What was agreed, and where it’s written down', maxLength: 500 },
      ],
      onSave: (v: FormValues) => {
        const title = String(v.title).trim().slice(0, 80)
        if (!title) return 'Add a short name.'
        const payer = PAYERS.find(([p]) => p === v.payer)?.[0] ?? 'former_partner'
        const share = Math.round(Number(v.share))
        if (payer === 'split' && !(share >= 0 && share <= 100)) return 'Your share should be between 0 and 100.'
        const start = String(v.start)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return 'Choose the date it started.'
        const [kind, id] = String(v.link).split(':')
        const patch = {
          title,
          payer,
          her_share_pct: payer === 'split' ? share : payer === 'me' ? 100 : 0,
          category_id: kind === 'cat' && bills.some((c) => c.id === id) ? id! : null,
          debt_id: kind === 'debt' && data.debts.some((d) => d.id === id) ? id! : null,
          start_date: start,
          notes: String(v.notes || '').slice(0, 500) || null,
        }
        if (x) change([{ kind: 'update', list: 'arrangements', id: x.id, patch }], { message: 'Saved' })
        else change([{ kind: 'insert', list: 'arrangements', row: { id: crypto.randomUUID(), ...patch } }], { message: 'Added' })
      },
      onDelete: x ? () => void change([{ kind: 'delete', list: 'arrangements', id: x.id }], { message: 'Removed' }) : undefined,
    })
  }

  const markPaid = (a: Arrangement) => change(markArrangementPaidOps(data, a.id, today), { message: `${a.title}: marked as paid this month` })

  return (
    <section data-testid="arrangements" aria-labelledby="agreements-title" className="grid gap-3.5">
      <div>
        <Row>
          <h2 id="agreements-title">Who pays for what</h2>
          <button type="button" className={btn('ghost', 'sm')} onClick={() => edit(null)}>
            Add an agreement
          </button>
        </Row>
        <p className="mt-1 text-[15px] text-soft">What you and your former partner agreed about who pays{kids ? ', for the home and for the children' : ''}. Tap one to change it.</p>
      </div>
      {shown.length === 0 && (
        <p className="rounded-[22px] border-2 border-dashed border-sand px-[18px] py-4 text-[15px] text-soft">
          Nothing added yet. For example: “Former partner pays the car loan until the house is sold.”{kids ? ' Or tap one of the children’s costs below.' : ''}
        </p>
      )}
      {shown.map((a) => {
        const c = check(a.id)
        const st = c ? STATE[c.state] : undefined
        const docs = linked('arrangement_id', a.id)
        return (
          <div key={a.id} className="rounded-[22px] bg-card px-[18px] py-4 shadow-card">
            <button type="button" className="block w-full text-left" onClick={() => edit(a)}>
              <span className="sr-only">Edit </span>
              <span className="block text-base font-semibold">{a.title}</span>
              <span className="mt-0.5 block text-sm text-soft">
                {payerText(a)}
                {c?.linkedName ? ` · ${c.linkedName}` : ''}
                {c?.amount != null ? ` · ${fmt(c.amount)} ${everyWords(c.everyMonths)}` : ''}
                {c?.herPart != null && a.payer === 'split' ? ` (yours ${fmt(roundMoney(c.herPart))})` : ''} · since {shortDate(a.start_date)}
              </span>
              {a.notes && <span className="mt-1 block text-sm break-words text-soft italic">{a.notes}</span>}
            </button>
            {docs.length > 0 && <DocLink docs={docs} />}
            {st && c?.state !== 'missing' && (
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-sm text-soft">{st[0]}</span>
                <Pill tone={st[2]}>{st[1]}</Pill>
              </div>
            )}
            {c?.state === 'missing' && (
              <div className="mt-3 rounded-[18px] bg-peach px-3.5 py-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[15px] text-[light-dark(#5a3a26,var(--ink))]">
                    <b>No payment shows for {c.linkedName ?? a.title} this month.</b> Your former partner agreed to pay it
                    {c.amount !== null ? ` (${fmt(c.amount)}` : ''}
                    {c.dueDate ? `${c.amount !== null ? ', ' : ' ('}due ${dateWithYear(c.dueDate, today)})` : c.amount !== null ? ')' : ''}. If it’s been paid, tap It’s paid.
                  </p>
                  <Pill tone="white">Check</Pill>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <button type="button" className={btn('solid', 'sm', 'px-2')} onClick={() => markPaid(a)}>
                    It’s paid
                  </button>
                  <Link to="/ask" state={{ ask: `My former partner agreed to pay ${c.linkedName ?? a.title}, but no payment shows this month. What should I do?` }} className={btn('plain', 'sm', 'px-2 !text-amber shadow-none')}>
                    What can I do?
                  </Link>
                </div>
              </div>
            )}
          </div>
        )
      })}
      {kidsToAdd.length > 0 && (
        <div data-testid="kids-to-add">
          <p className="text-[13px] font-bold tracking-[0.03em] text-soft uppercase">Common costs for the children</p>
          <p className="mt-1 text-[15px] text-soft">Tap one to say who pays. Skip anything you don’t have.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {kidsToAdd.map((k) => (
              <button key={k} type="button" onClick={() => edit(null, k)} className="min-h-11 rounded-full border-2 border-dashed border-sand bg-card px-4 text-[15px] font-semibold text-ink">
                + {k}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
