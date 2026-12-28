import { useRef, useState, type ChangeEvent } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { AddSpendingButton, useSheets } from '~/components/Sheets'
import { useToast } from '~/components/Toast'
import { LiveBank } from '~/components/LiveBank'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Amt, Card, Head, Pill, Row, Sheet, SheetActions, Stack, btn, linkBtn } from '~/components/ui'
import { csvProvider, ruleFor, type ImportedRow } from '~/lib/bank'
import { acceptAllOps, addRuleOps, alwaysSkipOps, importOps, includeOps, includeThisOneOps, reopenOps, setCategoryOps, skipOps, toRules } from '~/lib/bank-actions'
import { monthStart } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { monthName, shortDate } from '~/lib/dates'
import { useChange, type HouseholdData, type Row as DbRow } from '~/lib/household'
import { recordMatchOps, supportMatches } from '~/lib/support-actions'

export const Route = createFileRoute('/_app/bank')({
  head: () => ({ meta: [{ title: 'Bank payments · Monelle' }] }),
  component: Bank,
})

type Item = DbRow<'bank_items'>
type Tab = 'review' | 'included' | 'skipped'
const TABS: [Tab, string][] = [
  ['review', 'To check'],
  ['included', 'Included'],
  ['skipped', 'Skipped'],
]
const MAX_FILE_BYTES = 2_000_000

/** A small statement dated this month, so she can try the inbox without a real file. */
function sampleCsv(today: string): string {
  const first = monthStart(today)
  const day = (ago: number) => {
    const d = new Date(`${today}T00:00:00`)
    d.setDate(d.getDate() - ago)
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return iso < first ? first : iso
  }
  return [
    'Date,Description,Amount',
    `${day(0)},Fresh Market #214,-41.20`,
    `${day(1)},Bus fare,-2.75`,
    `${day(1)},Netflix,-15.49`,
    `${day(2)},"Kids Swim School",-85.00`,
    `${day(2)},Transfer to savings,-100.00`,
    `${day(3)},Refund Amazon,12.99`,
    `${day(4)},Cafe Nero,-6.40`,
    `${day(4)},Venmo payment to M. Reyes,-40.00`,
  ].join('\n')
}

function Bank() {
  const { view, error } = useMoney()
  const { change } = useChange()
  const toast = useToast()
  const { openForm } = useSheets()
  const [tab, setTab] = useState<Tab>('review')
  const [unreadable, setUnreadable] = useState<string[] | null>(null)
  /** Lines of the last file that had no date or amount we could read. */
  const [missed, setMissed] = useState(0)
  const fileRef = useRef<HTMLInputElement>(null)
  if (!view) return <PageLoading error={error} />
  const { data, today } = view
  const month = monthName(today)
  const spendCats = data.categories.filter((c) => c.bucket !== 'fixed')
  const catName = (id: string | null) => data.categories.find((c) => c.id === id)?.name
  const rules = toRules(data.bankRules)

  async function importText(text: string, fileName: string, d: HouseholdData) {
    const r = await csvProvider.load({ text, fileName }, today)
    if (!r.ok) {
      setUnreadable(r.found)
      return
    }
    setMissed(r.unreadable)
    addRows(r.rows, null, d, r.outsideMonth)
  }

  /** Statement or live-bank rows -> review inbox, with a short note of what happened. */
  function addRows(rows: ImportedRow[], connectionId: string | null, d: HouseholdData, outsideMonth = 0) {
    const plan = importOps(d, rows, connectionId)
    setTab('review')
    if (connectionId && !plan.added) return toast.show('You’re up to date. No new payments.')
    const parts = [`${plan.added} payment${plan.added === 1 ? '' : 's'} added`]
    if (plan.autoIncluded) parts.push(`${plan.autoIncluded} added to your budget by themselves`)
    if (plan.skippedByRule) parts.push(`${plan.skippedByRule} skipped, as you asked`)
    if (plan.alreadyImported && !connectionId) parts.push(`${plan.alreadyImported} already here`)
    if (outsideMonth) parts.push(`${outsideMonth} outside ${month} left out`)
    if (!plan.ops.length) return toast.show(`${parts.join(', ')}.`)
    change(plan.ops, { message: `${parts.join(', ')}.` })
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.currentTarget.files?.[0]
    e.currentTarget.value = ''
    if (!f) return
    if (f.size > MAX_FILE_BYTES) return toast.show('That file is too large. Try exporting just this month.')
    try {
      await importText(await f.text(), f.name, data)
    } catch {
      toast.show('Couldn’t read that file.')
    }
  }

  function include(item: Item) {
    const ops = includeOps(data, item, item.suggested_category_id)
    if (!ops) return toast.show('Choose what it was for first.')
    change(ops, { message: `Included in ${catName(item.suggested_category_id)}` })
  }

  function addRule() {
    openForm({
      title: 'Tell Monelle what to do next time',
      sub: 'For payments from your bank whose name has these words in it.',
      fields: [
        { key: 'match', label: 'If the payment name has the word', placeholder: 'For example, Netflix' },
        { key: 'action', label: 'Then', type: 'select', value: 'skip', options: [['skip', 'Always skip it'], ...spendCats.map((c): [string, string] => [c.id, `Count it as ${c.name}`])] },
      ],
      onSave: (v) => {
        const skip = v.action === 'skip'
        const ops = addRuleOps(data, String(v.match), skip ? 'skip' : 'categorize', skip ? null : String(v.action))
        if (typeof ops === 'string') return ops
        change(ops, { message: 'Saved. Monelle will do this next time.' })
      },
    })
  }

  const items = data.bankItems.filter((i) => i.status === tab)
  const count = (t: Tab) => data.bankItems.filter((i) => i.status === t).length
  const review = data.bankItems.filter((i) => i.status === 'review')
  const sugIn = review.filter((i) => !i.suggest_skip && i.amount > 0 && i.suggested_category_id && spendCats.some((c) => c.id === i.suggested_category_id)).length
  const sugSkip = review.filter((i) => i.suggest_skip || i.amount < 0).length
  const ruleSkipped = data.bankItems.filter((i) => i.status === 'skipped' && i.skipped_by_rule).length

  // Deposits that look like an expected support payment (within 10%, within a week of the due date).
  const supportMatch = new Map(supportMatches(data, today).map((m) => [m.depositId, m]))
  const supportLabel = (it: Item) => {
    const m = supportMatch.get(it.id)
    if (!m) return null
    const name = data.income.find((i) => i.id === m.incomeSourceId)?.name ?? 'Support'
    return { m, text: `Looks like ${name} for ${monthName(m.month)}${m.status === 'partial' ? `, ${fmt(m.expected - m.amount)} short` : ''}` }
  }

  function actions(it: Item) {
    if (it.status === 'review') {
      if (it.amount < 0) {
        const sup = supportLabel(it)
        return (
          <>
            {sup && (
              <button
                type="button"
                className={btn('solid', 'sm')}
                onClick={() => {
                  const ops = recordMatchOps(data, sup.m)
                  if (typeof ops !== 'string') change(ops, { message: `Recorded as support for ${monthName(sup.m.month)}` })
                }}
              >
                Record as support
              </button>
            )}
            <button type="button" className={btn('plain', 'sm')} onClick={() => change(skipOps(it), { message: 'Skipped. It won’t count.' })}>
              Skip
            </button>
          </>
        )
      }
      const hasSkipRule = !!ruleFor(rules, it.description, 'skip')
      return (
        <>
          <select
            aria-label={`What ${it.description} was for`}
            className="min-h-11 w-full rounded-[14px] border border-line bg-bg px-3 py-2 text-[15px]"
            value={it.suggested_category_id ?? ''}
            onChange={(e) => change(setCategoryOps(it, e.target.value))}
          >
            {!spendCats.some((c) => c.id === it.suggested_category_id) && <option value="">Choose what it was for</option>}
            {spendCats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="button" className={btn(it.suggest_skip ? 'ghost' : 'solid', 'sm', 'flex-1')} onClick={() => include(it)} aria-label={`Include ${it.description}`}>
            Include
          </button>
          <button type="button" className={btn(it.suggest_skip ? 'solid' : 'ghost', 'sm', 'flex-1')} onClick={() => change(skipOps(it), { message: 'Skipped. It won’t count.' })} aria-label={`Skip ${it.description}`}>
            Skip
          </button>
          {!hasSkipRule && (
            <button
              type="button"
              className={linkBtn}
              onClick={() => {
                const r = alwaysSkipOps(data, it)
                if (r) change(r.ops, { message: `Payments to ${r.name} will be skipped from now on` })
              }}
            >
              Always skip this one
            </button>
          )}
        </>
      )
    }
    if (it.status === 'skipped' && it.skipped_by_rule) {
      const rule = ruleFor(rules, it.description, 'skip')
      return (
        <>
          <span className="text-sm text-soft">Payments to this place are always skipped.</span>
          <button type="button" className={btn('ghost', 'sm')} onClick={() => (change(includeThisOneOps(data, it), { message: 'Moved to To check. Choose what it was for and tap Include.' }), setTab('review'))}>
            Include this one
          </button>
          {rule && (
            <button type="button" className={linkBtn} onClick={() => change([{ kind: 'remove', list: 'bankRules', ids: [rule.id] }], { message: 'Done. These will wait for you to check.' })}>
              Stop skipping these
            </button>
          )}
        </>
      )
    }
    return (
      <>
        <Pill tone={it.status === 'included' ? 'ok' : 'warn'}>{it.status === 'included' ? `Counted in ${catName(it.suggested_category_id) ?? 'spending'}` : 'Not counted'}</Pill>
        <button type="button" className={linkBtn} onClick={() => change(reopenOps(it), { message: 'Moved back to To check' })}>
          Move back to To check
        </button>
      </>
    )
  }

  return (
    <>
      <Head title="Bank payments" sub="Nothing counts until you tap Include." back={{ to: '/more' }} action={<AddSpendingButton />} />
      <Stack>
        <div role="tablist" aria-label="Bank payments" className="grid grid-cols-3 gap-1 rounded-full bg-card p-1 shadow-card">
          {TABS.map(([t, label]) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`min-h-11 rounded-full px-2 text-[15px] font-semibold whitespace-nowrap ${tab === t ? 'bg-sage-bg text-sage-dark' : 'text-soft'}`}
            >
              {label} ({count(t)})
            </button>
          ))}
        </div>

        {missed > 0 && (
          <div role="alert" className="rounded-[22px] bg-peach px-4 py-3.5 text-[15px] text-amber">
            <p>
              <b>{missed === 1 ? '1 line in your file isn’t here.' : `${missed} lines in your file aren’t here.`}</b> We couldn’t read a date or an amount on {missed === 1 ? 'it' : 'them'}. Look at your bank statement. If you bought something that’s missing here, tap I spent something to add it.
            </p>
            <button type="button" className={btn('plain', 'sm', 'mt-2.5')} onClick={() => setMissed(0)}>
              OK
            </button>
          </div>
        )}

        {tab === 'review' && (sugIn > 0 || sugSkip > 0) && (
          <div className="grid gap-1.5">
            <button
              type="button"
              className={btn('ghost', 'md', 'w-full')}
              onClick={() => {
                const r = acceptAllOps(data)
                change(r.ops, { message: `Suggestions applied: ${r.included} included, ${r.skipped} skipped` })
              }}
            >
              Accept Monelle’s suggestions ({sugIn + sugSkip})
            </button>
            <p className="text-center text-sm text-soft">
              {sugIn} to include, {sugSkip} suggested to skip
            </p>
          </div>
        )}

        <div role="tabpanel" className="grid gap-3.5">
          {items.map((it) => {
            const sup = it.status === 'review' ? supportLabel(it) : null
            return (
              <div key={it.id} className="rounded-[26px] bg-card px-[18px] py-4 shadow-card" data-testid="bank-item">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 text-[17px] font-semibold break-words">{it.description}</p>
                  <Amt className={`text-base font-semibold ${it.amount < 0 ? 'text-sage' : ''}`}>
                    {it.amount < 0 ? '+' : ''}
                    {fmt(Math.abs(it.amount))}
                  </Amt>
                </div>
                <p className="mt-0.5 text-sm text-soft">
                  {shortDate(it.posted_on)}
                  {it.account_name ? ` · ${it.account_name}` : ''}
                  {it.auto_included ? ' · added automatically' : ''}
                </p>
                {sup ? (
                  <p className="mt-0.5 text-sm font-semibold text-sage-dark">{sup.text}</p>
                ) : (
                  it.reason && it.status === 'review' && <p className="mt-0.5 text-sm text-amber">Suggested skip: {it.reason.charAt(0).toLowerCase() + it.reason.slice(1)}</p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">{actions(it)}</div>
              </div>
            )
          })}
          {items.length === 0 && (
            <p className="rounded-[22px] bg-card px-5 py-4 text-soft shadow-card">{tab === 'review' ? (data.bankItems.length ? 'All caught up.' : 'Nothing to check yet. You can bring in payments from your bank below.') : 'Nothing here yet.'}</p>
          )}
          {tab === 'review' && ruleSkipped > 0 && (
            <p className="px-1 text-sm text-soft">
              {ruleSkipped} from places you always skip went straight to Skipped.{' '}
              <button type="button" className={linkBtn} onClick={() => setTab('skipped')}>
                See them
              </button>
            </p>
          )}
        </div>

        <Card>
          <h2>Bring in payments from your bank</h2>
          <p className="mt-1.5 text-[15px] text-soft">Only {month} payments are read, and each one waits here for you. Nothing counts until you tap Include.</p>
          <ol className="mt-2.5 mb-3.5 grid list-decimal gap-1 pl-5 text-[15px]">
            <li>On a computer, sign in to your bank’s website.</li>
            <li>Open your account and look for <b className="font-semibold">Download</b> or <b className="font-semibold">Export</b> near your list of payments.</li>
            <li>Choose the file type called <b className="font-semibold">CSV</b> and save it.</li>
            <li>Come back here and tap <b className="font-semibold">Choose the file</b>.</li>
          </ol>
          <p className="mb-3.5 text-sm text-soft">Can’t find it? Many banks call it a statement download. Their help page or phone line can tell you where it is. Or just tap I spent something when you buy things.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn('solid', 'sm')} onClick={() => fileRef.current?.click()}>
              Choose the file
            </button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" aria-label="Choose the file" onChange={(e) => void onFile(e)} />
            <button type="button" className={btn('ghost', 'sm')} onClick={() => void importText(sampleCsv(today), 'sample-statement.csv', data)}>
              Try a sample file
            </button>
          </div>
          <label className="mt-4 flex cursor-pointer items-center gap-3 border-t border-line pt-4">
            <input
              type="checkbox"
              role="switch"
              checked={data.profile.auto_include_known_vendors}
              onChange={(e) =>
                change([{ kind: 'profile', patch: { auto_include_known_vendors: e.target.checked } }], {
                  message: e.target.checked ? 'Places you’ve included before will be added automatically' : 'Everything will wait for you to check',
                  undoable: false,
                })
              }
              className="relative h-7 w-[46px] flex-none cursor-pointer appearance-none rounded-full bg-track transition-colors checked:bg-sage after:absolute after:top-[3px] after:left-[3px] after:size-[22px] after:rounded-full after:bg-white after:transition-[left] checked:after:left-[21px] motion-reduce:after:transition-none"
            />
            <span>
              <b className="font-semibold">Add payments automatically from places I’ve included before</b>
              <br />
              <span className="text-sm text-soft">Everything else still waits for you here. You can undo any of them.</span>
            </span>
          </label>
        </Card>

        <LiveBank onRows={(rows, connectionId) => addRows(rows, connectionId, data)} />

        <Card>
          <Row>
            <h2>Places you’ve sorted ({data.bankRules.length})</h2>
            <button type="button" className={btn('ghost', 'sm')} onClick={addRule}>
              Add one
            </button>
          </Row>
          {data.bankRules.length ? (
            <ul className="m-0 mt-1.5 list-none p-0">
              {data.bankRules.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 border-t border-line py-3 first:border-t-0">
                  <span>
                    {r.action === 'skip' ? (
                      <>
                        Always skip <b className="font-semibold">{r.display_name}</b>
                      </>
                    ) : (
                      <>
                        <b className="font-semibold">{r.display_name}</b> goes to {catName(r.category_id) ?? 'a removed category'}
                      </>
                    )}
                    {r.learned && <span className="block text-[13px] text-soft">Learned from what you did</span>}
                  </span>
                  <button type="button" className={linkBtn} aria-label={`Remove rule for ${r.display_name}`} onClick={() => change([{ kind: 'remove', list: 'bankRules', ids: [r.id] }], { message: 'Done. These will wait for you to check.' })}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-sm text-soft">Nothing yet. When you tap Always skip this one, or include a payment, Monelle remembers the place for next time.</p>
          )}
        </Card>
      </Stack>

      <Sheet open={unreadable !== null} onClose={() => setUnreadable(null)} label="Couldn’t read that file">
        <p className="text-soft">
          This doesn’t look like a bank payments file. Monelle needs one with a date, a description and an amount for each payment. Try downloading it again and choose CSV.
          {unreadable?.length ? ` Found: ${unreadable.join(', ')}.` : ' The file looks empty.'}
        </p>
        <SheetActions>
          <button type="button" className={btn()} onClick={() => setUnreadable(null)}>
            OK
          </button>
        </SheetActions>
      </Sheet>
    </>
  )
}
