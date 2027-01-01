import { useState, type ReactNode } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useSheets } from '~/components/Sheets'
import { Icon } from '~/components/Icon'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Card, Head, Stack, btn, parseAmount } from '~/components/ui'
import { affordCheck, noAmountSet } from '~/lib/finance'
import { verdictText } from '~/lib/afford-text'
import { formatMoney as fmt } from '~/lib/format'
import { z } from 'zod'

/** Where she opened it from, so Back goes there: Home (default), My month or More. */
const Search = z.object({ from: z.enum(['budget', 'more']).optional().catch(undefined) })

export const Route = createFileRoute('/_app/afford')({
  head: () => ({ meta: [{ title: 'Can I afford it? · Monelle' }] }),
  validateSearch: Search,
  component: Afford,
})

const CHIPS = [25, 60, 150, 400]

function Afford() {
  const { view, error } = useMoney()
  const { openAddSpending } = useSheets()
  const { from } = Route.useSearch()
  const [amountText, setAmountText] = useState('')
  const [what, setWhat] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  if (!view) return <PageLoading error={error} />
  const { data, h, today } = view

  const options = data.categories.filter((c) => c.bucket !== 'fixed')
  const head = <Head title="Can I afford it?" back={{ to: from === 'budget' ? '/budget' : from === 'more' ? '/more' : '/home' }} />
  if (!options.length)
    return (
      <>
        {head}
        <Card>
          <p className="text-soft">First add what you spend money on. Open My month and tap Add a grocery or transport cost.</p>
        </Card>
      </>
    )

  const cat = options.find((c) => c.id === picked) ?? options.find((c) => c.bucket === 'flexible') ?? options[0]!
  const amount = parseAmount(amountText)
  const r = affordCheck(h, today, amount, cat.id)
  const variable = cat.bucket === 'variable'
  const v = verdictText(r, cat.name, cat.monthly_limit, variable)
  const catRow: [string, number, number] = [`${cat.name} money left`, r.category.before, r.category.after]
  const spendRows: [string, number, number][] = [
    ['Spending money this week', r.week.before, r.week.after],
    ['Spending money this month', r.month.before, r.month.after],
  ]
  // Groceries and transport have their own money, so show that first: it's what moves.
  // With no money coming in there is no spending money: what moves is her own money.
  const rows: [string, number, number][] = r.own ? [['Your own money', r.own.before, r.own.after]] : variable ? [catRow, ...spendRows] : noAmountSet(cat.bucket, cat.monthly_limit) ? spendRows : [...spendRows, catRow]
  const catLeft = r.category.before
  const seesMoney = !r.own || r.own.before > 0
  const panel = { empty: 'bg-warm text-ink', ok: 'bg-sage-bg text-[light-dark(#2f4d3d,var(--sage-dark))]', warn: 'bg-peach text-[light-dark(#4a3326,var(--ink))]', over: 'bg-rose-bg text-rose' }[v.tone]
  const dot = { empty: 'bg-card text-soft', ok: 'bg-sage text-on-sage', warn: 'bg-amber text-on-amber', over: 'bg-rose text-[light-dark(#fff,#2a1512)]' }[v.tone]

  return (
    <>
      {head}
      <Stack className="max-w-[640px]">
        <div className="grid gap-1.5">
          <label htmlFor="affAmt" className="text-base font-semibold">
            How much is it?
          </label>
          <div className="flex min-h-16 items-center rounded-[18px] bg-card px-4 shadow-card focus-within:outline-2 focus-within:outline-sage">
            <span className="text-[28px] text-soft" aria-hidden="true">
              $
            </span>
            <input id="affAmt" aria-label="How much?" className="min-w-0 flex-1 bg-transparent px-1 text-[28px] outline-none" type="number" inputMode="decimal" min={0} step={1} placeholder="0" value={amountText} onChange={(e) => setAmountText(e.target.value)} />
          </div>
          <div className="mt-1 flex flex-wrap gap-2">
            {CHIPS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={amount === n}
                onClick={() => setAmountText(String(n))}
                className={`min-h-11 rounded-full px-4 text-[15px] font-semibold ${amount === n ? 'bg-sage text-on-sage' : 'bg-card text-ink shadow-card'}`}
              >
                {fmt(n)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-1.5">
          <label htmlFor="affWhat" className="text-base font-semibold">
            What is it? (optional)
          </label>
          <input id="affWhat" className="min-h-[52px] w-full rounded-[18px] bg-card px-4 text-[17px] shadow-card" maxLength={80} placeholder="e.g. Pizza night with the kids" value={what} onChange={(e) => setWhat(e.target.value)} />
        </div>

        {/* Tappable choices rather than a dropdown: the iPhone picker could reopen after a choice. */}
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-base font-semibold">What part of your plan is it from?</legend>
          <div className="flex flex-wrap gap-2">
            {options.map((c) => {
              const on = c.id === cat.id
              return (
                <label key={c.id} className={`relative grid min-h-[42px] cursor-pointer place-items-center rounded-full px-4 text-[15px] font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sage ${on ? 'bg-sage text-on-sage' : 'bg-card text-ink shadow-card'}`}>
                  <input type="radio" name="affCat" value={c.id} checked={on} onChange={() => setPicked(c.id)} className="absolute inset-0 m-0 cursor-pointer appearance-none rounded-full opacity-0" />
                  {c.name}
                </label>
              )
            })}
          </div>
          <p className="text-sm text-soft" data-testid="afford-source">
            {r.own
              ? 'There’s no spending money in your plan until money starts coming in.'
              : variable
              ? `${cat.name} has its own money in your plan: ${fmt(cat.monthly_limit)} a month, ${fmt(Math.max(0, catLeft))} left. It’s paid from there first, so your spending money only goes down if you go past that.`
              : `${cat.name} comes out of your spending money.`}
          </p>
        </fieldset>

        <div aria-live="polite" className={`rounded-[26px] px-[22px] py-5 ${panel}`}>
          <div className="flex items-center gap-3">
            <span className={`grid size-[26px] flex-none place-items-center rounded-full ${dot}`} aria-hidden="true">
              <Icon name={v.tone === 'empty' ? 'afford' : v.tone === 'ok' ? 'check' : 'close'} size={15} strokeWidth={2.6} />
            </span>
            <h2 className="text-[30px] leading-[1.1]">{v.title}</h2>
          </div>
          <p className="mt-2 text-[17px]">{v.body}</p>
        </div>

        {amount > 0 && seesMoney && (
          <Card className="rounded-[22px] py-4">
            <p className="text-base text-soft">What changes</p>
            <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 text-[15px]">
              {rows.map(([label, before, after]) => (
                <Row2 key={label} label={label}>
                  {before === after ? (
                    <>
                      {fmt(before)} <span className="font-normal text-soft">· no change</span>
                    </>
                  ) : (
                    <>
                      {fmt(before)} → <span className={after < 0 ? 'text-rose' : ''}>{fmt(after)}</span>
                    </>
                  )}
                </Row2>
              ))}
              {!r.own && <Row2 label="Safety cushion">{r.emergencyDelayWeeks === null ? 'Uses savings' : r.emergencyDelayWeeks > 0 ? `About ${r.emergencyDelayWeeks} week${r.emergencyDelayWeeks === 1 ? '' : 's'} later` : 'No change'}</Row2>}
            </div>
          </Card>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" className={btn('solid', 'md', 'px-2')} disabled={!(amount > 0)} aria-describedby={amount > 0 ? undefined : 'afford-why'} onClick={() => openAddSpending({ amount, categoryId: cat.id, note: what })}>
            I bought it
          </button>
          <Link
            to="/ask"
            state={amount > 0 ? { ask: `I’m thinking of spending ${fmt(amount)} on ${what.trim() ? what.trim() : cat.name.toLowerCase()}. Is that wise right now?` } : undefined}
            className={btn('plain', 'md', 'px-2')}
          >
            Ask Monelle
          </Link>
        </div>
        {!(amount > 0) && (
          <p id="afford-why" className="mt-1.5 text-[13px] text-soft">
            Type how much it costs at the top to use I bought it.
          </p>
        )}
        <p className="text-center text-[13px] text-soft">General information, not financial advice.</p>
      </Stack>
    </>
  )
}

function Row2({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <span className="text-soft">{label}</span>
      <b className="text-right font-semibold whitespace-nowrap">{children}</b>
    </>
  )
}
