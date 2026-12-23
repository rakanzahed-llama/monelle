import { useState, type ReactNode } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Icon } from '~/components/Icon'
import { Alert, Card, Disclaimer, Field, Head, Muted, Pill, Stack, btn, inputCls, parseAmount } from '~/components/ui'
import { lookAhead, plan, planShortfallMessage, shortfallWarning, spendableBalance, sumMoney, tightReason, whatIf, type IsoDate, type LookAheadWeek, type TightReason, type WhatIfChanges } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { duration, shortDate } from '~/lib/dates'
import { CheckBalances } from '~/components/CheckBalances'
import { CheckDays } from '~/components/CheckDays'
import { HELP } from '~/lib/field-help'
import { z } from 'zod'

const Search = z.object({ try: z.enum(['income', 'bill', 'new', 'oneoff']).optional().catch(undefined) })

export const Route = createFileRoute('/_app/plan')({
  head: () => ({ meta: [{ title: 'Plan ahead · Monelle' }] }),
  validateSearch: Search,
  component: PlanAhead,
})

function PlanAhead() {
  return (
    <>
      <Head title="Plan ahead" sub="Will you have enough over the next three months?" back={{ to: '/more' }} />
      <PlanTools />
      <Disclaimer />
    </>
  )
}

function PlanTools() {
  const { view, error } = useMoney()
  if (!view) return <PageLoading error={error} />
  return (
    <Stack>
      <CheckDays data={view.data} where="plan" />
      <CheckBalances data={view.data} today={view.today} only="checking" />
      <LookAheadCard key={view.today} />
      <WhatIfCard />
    </Stack>
  )
}

// ---------------------------------------------------------------- look ahead

function LookAheadCard() {
  const { view } = useMoney()
  const { h, today } = view!
  const own = spendableBalance(h.accounts)
  const [startText, setStartText] = useState(String(own))
  const [open, setOpen] = useState<string | null>(null)
  const start = startText.trim() === '' ? 0 : parseAmount(startText)
  const la = lookAhead(h, today, start)
  const lowWeek = la.weeks.find((w) => w.lowest === la.lowest)
  const why = tightReason(la, h, today)

  return (
    <Card data-testid="look-ahead">
      <h2>The next three months</h2>
      <BalanceChart weeks={la.weeks} start={start} />
      {why ? (
        <TightExplained r={why} allowance={plan(h).flexibleAllowance} today={today} />
      ) : (
        <p className="mt-2.5 text-base">
          <b className="font-semibold">You should have enough for the next three months.</b> At the lowest point, around {shortDate(lowWeek?.start ?? today)}, you’d still have <b className="font-semibold">{fmt(la.lowest)}</b>.
        </p>
      )}
      <div className="mt-3 max-w-[260px]">
        <Field label="Starting from" htmlFor="la-start" info="The money you have today, usually what’s in your everyday account. Monelle fills this in from What’s mine. You can change it." hint={own ? undefined : 'Add your everyday account on What’s mine to start from it.'}>
          <input id="la-start" className={inputCls} type="number" inputMode="decimal" step="any" value={startText} onChange={(e) => setStartText(e.target.value)} />
        </Field>
      </div>
      <details className="group" open={!!la.firstShortDate}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[15px] font-semibold text-sage [&::-webkit-details-marker]:hidden">
          Show week by week
          <span className="transition-transform group-open:rotate-90" aria-hidden="true">
            <Icon name="chevron" size={14} strokeWidth={2} />
          </span>
        </summary>
        <ul className="m-0 mt-1 list-none p-0">
          {la.weeks.map((w) => (
            <WeekRow key={w.start} w={w} below={la.days.filter((d) => d.date >= w.start && d.date <= w.end && d.balance < 0).map((d) => d.date)} open={open === w.start} onToggle={() => setOpen((x) => (x === w.start ? null : w.start))} />
          ))}
        </ul>
        <Muted className="mt-2 text-[13px]">Tap a week to see what comes in and goes out. Pay and support land on the days they usually arrive, bills on their due days (the whole bill, when it doesn’t come every month), saving on the 1st, and spending money is spread evenly.</Muted>
      </details>
    </Card>
  )
}

/** Why money looks tight, and what she can do, in plain words. */
function TightExplained({ r, allowance, today }: { r: TightReason; allowance: number; today: IsoDate }) {
  const next = r.nextIn
  const nextWhat = next ? (next.kind === 'support' ? 'your support payment' : next.kind === 'income' ? 'pay' : next.name.toLowerCase()) : null
  const until = next ? `${nextWhat} arrives on ${shortDate(next.date)}` : shortDate(r.lowestOn)
  const billTotal = sumMoney(r.bills.map((b) => -b.amount))
  const names = r.bills.slice(0, 3).map((b) => b.name)
  const more = r.bills.length - names.length
  const biggest = r.bills[0]
  const row = (label: string, amount: string, detail?: string) => (
    <li className="flex justify-between gap-3 py-1">
      <span className="min-w-0">
        {label}
        {detail && <span className="block text-sm text-soft">{detail}</span>}
      </span>
      <span className="flex-none whitespace-nowrap tabular-nums">{amount}</span>
    </li>
  )
  return (
    <div className="mt-2.5 text-base" role="status" data-testid="tight-explained">
      <p>
        <b className="font-semibold text-rose">Money looks tight around {shortDate(r.shortOn)}.</b> If things go as planned, you could be about <b className="font-semibold">{fmt(r.shortBy)}</b> short {next ? `just before ${until}` : `around ${until}`}.
      </p>
      <h3 className="mt-3 text-[13px] font-bold tracking-[0.03em] text-soft uppercase">Why this happens</h3>
      {r.timing ? (
        <>
          <p className="mt-1">
            Your plan adds up over the month. The problem is timing. {r.from === today ? 'From today' : `From ${shortDate(r.from)}`} until {until}:
          </p>
          <ul className="m-0 mt-1 list-none rounded-[18px] bg-warm px-3.5 py-1.5 text-[15px]">
            {row('You have', fmt(r.startAmount))}
            {billTotal > 0 && row('Bills', `−${fmt(billTotal)}`, `${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}`)}
            {r.saving > 0 && row('Moving to savings', `−${fmt(r.saving)}`)}
            {row('Everyday spending', `−${fmt(r.everyday)}`, 'Groceries, transport and spending money, at your usual pace')}
            <li className="flex justify-between gap-3 border-t border-line py-1 font-semibold">
              <span>Short by</span>
              <span className="whitespace-nowrap tabular-nums text-rose">{fmt(r.shortBy)}</span>
            </li>
          </ul>
          {r.months > 1 && <p className="mt-2 text-[15px] text-soft">The same thing happens just before your money comes in, in later months too.</p>}
        </>
      ) : (
        <p className="mt-1">Your plan is {fmt(-allowance)} short each month. More goes out than comes in, so your money gets a little lower each month.</p>
      )}
      <h3 className="mt-3 text-[13px] font-bold tracking-[0.03em] text-soft uppercase">What can help</h3>
      <ul className="m-0 mt-1 list-disc space-y-1 pl-5">
        {r.timing ? (
          <>
            <li>
              Spend about <b className="font-semibold">{fmt(r.perWeekLess)}</b> less a week until {shortDate(r.lowestOn)}.
            </li>
            <li>Or have about {fmt(Math.ceil(r.shortBy / 10) * 10)} more in your everyday account by {shortDate(r.shortOn)}. If you have savings, you could move some back.</li>
            {biggest && next?.kind === 'income' && (
              <li>
                Ask to move the due date for {biggest.name} to just after {shortDate(next.date)}. Many companies will do this if you call them.
              </li>
            )}
            {next?.kind === 'support' && <li>This counts on your support payment arriving on {shortDate(next.date)}. If it’s late, things could be tighter.</li>}
          </>
        ) : (
          <>
            <li>Lowering what you save for now is a fine first step. Open Goals and tap a goal to change its amount.</li>
            <li>Open My month to look at your bills and spending amounts.</li>
            <li>Try a change in What if below to see what would make it add up.</li>
          </>
        )}
      </ul>
    </div>
  )
}

/** A simple line of her balance at the end of each week, with month names under it. */
function BalanceChart({ weeks, start }: { weeks: LookAheadWeek[]; start: number }) {
  if (!weeks.length) return null
  const values = [start, ...weeks.map((w) => w.endBalance)]
  const lo = Math.min(0, ...values)
  const hi = Math.max(1, ...values)
  const W = 320
  const H = 110
  const x = (i: number) => (i / (values.length - 1)) * W
  const y = (v: number) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 16)
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const months: { i: number; label: string }[] = []
  weeks.forEach((w, i) => {
    const label = new Date(`${w.start}T00:00:00`).toLocaleDateString('en-US', { month: 'short' })
    if (!months.some((m) => m.label === label)) months.push({ i, label })
  })
  return (
    <figure className="m-0 mt-3" aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[110px] w-full" preserveAspectRatio="none">
        <path d={`${line} L${W},${H} L0,${H} Z`} fill="var(--sage-bg)" />
        {lo < 0 && <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="var(--rose)" strokeDasharray="4 4" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
        <path d={line} fill="none" stroke="var(--sage)" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 flex justify-between text-[13px] text-soft">
        {months.slice(0, 4).map((m) => (
          <span key={m.label}>{m.label}</span>
        ))}
      </div>
    </figure>
  )
}

function WeekRow({ w, below, open, onToggle }: { w: LookAheadWeek; below: IsoDate[]; open: boolean; onToggle: () => void }) {
  const first = below[0]
  const last = below.at(-1)
  const belowText = !first || !last ? null : first === last ? `Below $0 on ${shortDate(first)}` : last === w.end ? `Below $0 from ${shortDate(first)}` : `Below $0 from ${shortDate(first)} to ${shortDate(last)}`
  const out = w.bills + w.everyday + w.saving
  return (
    <li className="border-t border-line first:border-t-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-12 w-full items-center justify-between gap-3 py-2.5 text-left">
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-1.5 font-semibold">
            {shortDate(w.start)} to {shortDate(w.end)} {w.tight && <Pill tone="over">Tight</Pill>}
          </span>
          <span className="block text-sm text-soft">
            {w.moneyIn > 0 ? `In ${fmt(w.moneyIn)} · ` : ''}Out {fmt(out)}
          </span>
          {belowText && <span className="block text-sm text-rose">{belowText}</span>}
        </span>
        <span className={`flex-none text-right font-semibold tabular-nums ${w.endBalance < 0 ? 'text-rose' : ''}`}>{fmt(w.endBalance)}</span>
      </button>
      {open && (
        <div className="mb-3 rounded-[18px] bg-warm px-3.5 py-2.5 text-sm">
          {w.events.map((e, i) => (
            <div key={i} className="flex justify-between gap-3 py-1">
              <span>
                {shortDate(e.date)} · {e.name}
                {e.kind === 'support' ? ' (if it arrives)' : ''}
              </span>
              <span className={`whitespace-nowrap tabular-nums ${e.amount > 0 ? 'text-sage' : ''}`}>
                {e.amount > 0 ? '+' : '−'}
                {fmt(Math.abs(e.amount))}
              </span>
            </div>
          ))}
          <div className="flex justify-between gap-3 py-1 text-soft">
            <span>Everyday spending at your pace</span>
            <span className="tabular-nums">−{fmt(w.everyday)}</span>
          </div>
          <div className="flex justify-between gap-3 border-t border-line py-1 font-semibold">
            <span>Lowest this week</span>
            <span className="tabular-nums">{fmt(w.lowest)}</span>
          </div>
        </div>
      )}
    </li>
  )
}

// ---------------------------------------------------------------- what if

function WhatIfCard() {
  const { view } = useMoney()
  const { h } = view!
  const bills = h.categories.filter((c) => c.bucket === 'fixed' && c.id)
  const hasSupport = h.income.some((i) => i.isSupport)
  const [income, setIncome] = useState('')
  const [supportStops, setSupportStops] = useState(false)
  const [billId, setBillId] = useState('')
  const [billAmount, setBillAmount] = useState('')
  const [newCost, setNewCost] = useState('')
  const [oneOff, setOneOff] = useState('')
  // "Thinking about keeping the home?" on A big sum opens here with "A bill changes" chosen.
  const [choice, setChoice] = useState<Choice | null>(Route.useSearch().try ?? null)

  const changes: WhatIfChanges = {
    ownIncome: income.trim() ? parseAmount(income) : null,
    supportStops,
    billChange: billId && billAmount.trim() ? { categoryId: billId, amount: parseAmount(billAmount) } : null,
    newMonthlyCost: newCost.trim() ? parseAmount(newCost) : null,
    oneOff: oneOff.trim() ? parseAmount(oneOff) : null,
  }
  const any = changes.ownIncome != null || supportStops || !!changes.billChange || !!changes.newMonthlyCost || !!changes.oneOff
  const r = whatIf(h, changes)
  const short = shortfallWarning(r.after.plan)
  const reset = () => {
    setIncome('')
    setSupportStops(false)
    setBillId('')
    setBillAmount('')
    setNewCost('')
    setOneOff('')
    setChoice(null)
  }
  const ownNow = h.income.filter((i) => !i.isSupport).reduce((t, i) => t + i.amount, 0)
  const efText = (e: typeof r.before.emergency) => (e.reached ? 'Full' : e.monthsToTarget === null ? 'Not saving for it' : `Full in ${duration(e.monthsToTarget)}`)

  const pick = (c: Choice) => {
    setChoice((x) => (x === c ? null : c))
  }
  return (
    <section data-testid="what-if" className="grid gap-3.5">
      <div>
        <h2 className="text-[21px]">What if…</h2>
        <Muted className="mt-1 text-[15px]">Try a change and see what it does. Nothing is saved.</Muted>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {CHOICES.map(([c, label]) => (
          <button
            key={c}
            type="button"
            aria-pressed={choice === c}
            onClick={() => pick(c)}
            className={`min-h-[50px] rounded-[18px] px-2.5 text-[15px] font-semibold ${choice === c ? 'border-2 border-sage-bar bg-sage-bg text-sage-dark' : 'bg-card shadow-card'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {(choice || hasSupport) && (
        <Card>
          {choice === 'income' && (
            <Field label="My income becomes (a month)" htmlFor="wi-income" hint={`Now ${fmt(ownNow)}. For example, a new job or fewer hours.`} info={HELP.incomeAmount}>
              <input id="wi-income" className={inputCls} type="number" inputMode="decimal" step="any" placeholder={String(ownNow)} value={income} onChange={(e) => setIncome(e.target.value)} />
            </Field>
          )}
          {choice === 'bill' && (
            <Field label="A bill changes" htmlFor="wi-bill" hint="For example, keeping the house with a new mortgage, or moving somewhere cheaper.">
              <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-2">
                <select id="wi-bill" className={inputCls} value={billId} onChange={(e) => setBillId(e.target.value)} aria-label="Which bill">
                  <option value="">Choose a bill</option>
                  {bills.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({fmt(c.monthlyLimit)})
                    </option>
                  ))}
                </select>
                <input className={inputCls} type="number" inputMode="decimal" step="any" placeholder={billId ? 'Amount' : 'Choose a bill first'} aria-label="New amount for the bill" value={billAmount} onChange={(e) => setBillAmount(e.target.value)} disabled={!billId} />
              </div>
            </Field>
          )}
          {choice === 'new' && (
            <Field label="A new monthly cost" htmlFor="wi-new" hint="For example, childcare, a car payment or a lawyer’s payment plan.">
              <input id="wi-new" className={inputCls} type="number" inputMode="decimal" step="any" placeholder="0" value={newCost} onChange={(e) => setNewCost(e.target.value)} />
            </Field>
          )}
          {choice === 'oneoff' && (
            <Field label="Money in or out just once" htmlFor="wi-oneoff" hint="Money that comes in once, like a settlement. For money going out, like legal fees, put a minus sign first: -2000. It goes to your savings." info="Money that comes in or goes out just once, not every month. It changes your savings and what’s yours, not your monthly budget.">
              <input id="wi-oneoff" className={inputCls} type="number" inputMode="decimal" step="any" placeholder="0" value={oneOff} onChange={(e) => setOneOff(e.target.value)} />
            </Field>
          )}
          {hasSupport && (
            <label className="mb-2 flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] font-semibold">
              <input type="checkbox" className="size-[20px] accent-sage" checked={supportStops} onChange={(e) => setSupportStops(e.target.checked)} />
              Support payments stop
            </label>
          )}
        </Card>
      )}

      <Card className="pt-3.5 pb-2">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-4 text-[15px] [&>*]:border-t [&>*]:border-line [&>*]:py-2.5 [&>*:nth-child(-n+3)]:border-t-0" data-testid="what-if-results">
          <span className="text-[13px] font-bold tracking-[0.03em] text-soft uppercase">Each month</span>
          <span className="text-right text-[13px] font-bold tracking-[0.03em] text-soft uppercase">Now</span>
          <span className="text-right text-[13px] font-bold tracking-[0.03em] text-soft uppercase">What if</span>
          <Cmp label="Money in" a={r.before.plan.income} b={r.after.plan.income} />
          <Cmp label="Bills, groceries and transport" a={r.before.plan.essentials} b={r.after.plan.essentials} />
          <Cmp label="Saving" a={r.before.plan.savings} b={r.after.plan.savings} />
          <Cmp label="Spending money" a={r.before.plan.flexibleAllowance} b={r.after.plan.flexibleAllowance} strong />
          <Cmp label="A week, about" a={r.before.weekly} b={r.after.weekly} />
          <Cmp label="What’s yours, after what you owe" a={r.before.net} b={r.after.net} />
          <Text label="Safety cushion" a={efText(r.before.emergency)} b={efText(r.after.emergency)} />
        </div>
      </Card>

      {any && short && (
        <Alert tone="over">
          <p>{planShortfallMessage(short, fmt)}</p>
        </Alert>
      )}
      {any && (
        <div className="grid grid-cols-2 gap-2">
          <Link
            to="/ask"
            state={{ ask: `I’m thinking through a change: ${describe(changes, bills.find((b) => b.id === billId)?.name)}. My spending money would go from ${fmt(r.before.plan.flexibleAllowance)} to ${fmt(r.after.plan.flexibleAllowance)} a month. Can you help me think it through?` }}
            className={btn('ghost', 'sm')}
          >
            Talk it through with Monelle
          </Link>
          <button type="button" className={btn('plain', 'sm')} onClick={reset}>
            Start over
          </button>
        </div>
      )}
      <p className="text-center text-[13px] text-soft">A guess based on your plan, not a promise. Child support only counts once it arrives.</p>
    </section>
  )
}

type Choice = 'income' | 'bill' | 'new' | 'oneoff'
const CHOICES: [Choice, string][] = [
  ['income', 'My income changes'],
  ['bill', 'A bill changes'],
  ['new', 'A new monthly cost'],
  ['oneoff', 'A one-off cost'],
]

function describe(c: WhatIfChanges, billName?: string): string {
  const parts: string[] = []
  if (c.ownIncome != null) parts.push(`my income becomes ${fmt(c.ownIncome)} a month`)
  if (c.supportStops) parts.push('support payments stop')
  if (c.billChange) parts.push(`${billName ?? 'a bill'} becomes ${fmt(c.billChange.amount)}`)
  if (c.newMonthlyCost) parts.push(`a new cost of ${fmt(c.newMonthlyCost)} a month`)
  if (c.oneOff) parts.push(`a one-off ${c.oneOff > 0 ? 'amount in' : 'cost'} of ${fmt(Math.abs(c.oneOff))}`)
  return parts.join(', ')
}

function Cmp({ label, a, b, strong }: { label: string; a: number; b: number; strong?: boolean }) {
  const changed = Math.round(a * 100) !== Math.round(b * 100)
  return (
    <Line label={label} strong={strong}>
      <span className={`text-right tabular-nums ${changed ? 'text-soft line-through' : ''}`}>{fmt(a)}</span>
      <span className={`text-right tabular-nums ${changed ? (b < a ? 'font-semibold text-rose' : 'font-semibold text-sage-dark') : ''} ${strong ? 'font-semibold' : ''}`}>{fmt(b)}</span>
    </Line>
  )
}

function Text({ label, a, b }: { label: string; a: string; b: string }) {
  return (
    <Line label={label}>
      <span className="text-right">{a}</span>
      <span className="text-right">{b}</span>
    </Line>
  )
}

function Line({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <>
      <span className={strong ? 'font-semibold' : ''}>{label}</span>
      {children}
    </>
  )
}
