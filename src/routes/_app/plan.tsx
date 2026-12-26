import { useEffect, useId, useRef, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Icon } from '~/components/Icon'
import { Card, Disclaimer, Field, Head, Muted, Panel, Pill, Stack, btn, inputCls, linkBtn, parseAmount } from '~/components/ui'
import { applyWhatIf, daysBetween, lookAhead, noIncomeCover, outlook, plan, spendableBalance, sumMoney, tightReason, whatIf, type IsoDate, type Outlook, type OutlookWeek, type TightReason, type WeekLevel, type WhatIfChanges } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { shortDate } from '~/lib/dates'
import { whatIfAnswer } from '~/lib/what-if-answer'
import { CheckBalances } from '~/components/CheckBalances'
import { CheckDays } from '~/components/CheckDays'

const CHOICES = ['income', 'support', 'bill', 'new', 'cost', 'sum'] as const
type Choice = (typeof CHOICES)[number]
const Search = z.object({ try: z.enum(CHOICES).optional().catch(undefined) })

export const Route = createFileRoute('/_app/plan')({
  head: () => ({ meta: [{ title: 'Plan ahead · Monelle' }] }),
  validateSearch: Search,
  component: PlanAhead,
})

function PlanAhead() {
  return (
    <>
      <Head title="Plan ahead" sub="See if a tight week is coming, so it doesn’t catch you by surprise." back={{ to: '/more' }} />
      <PlanTools />
      <Disclaimer />
    </>
  )
}

function PlanTools() {
  const { view, error } = useMoney()
  if (!view) return <PageLoading error={error} />
  return <Plans key={view.today} />
}

/** The answer first (which weeks look tight), then each month, then trying a change. */
function Plans() {
  const { view } = useMoney()
  const { h, today, data } = view!
  const hasEveryday = h.accounts.some((a) => a.owner === 'mine' && a.type === 'checking')
  const [startText, setStartText] = useState(hasEveryday ? String(spendableBalance(h.accounts)) : '')
  const start = parseAmount(startText)
  const p = plan(h)
  const noIncome = p.income <= 0
  // Without her starting amount every week would look tight, so ask for it first.
  const known = startText.trim() !== ''
  const la = lookAhead(h, today, start)
  const o = outlook(la, h)

  return (
    <Stack>
      {noIncome ? (
        <NoIncome cover={noIncomeCover(h)} />
      ) : (
        <>
          {known && <Answer o={o} why={tightReason(la, h, today)} allowance={p.flexibleAllowance} today={today} />}
          <StartingAmount text={startText} onChange={setStartText} known={known} askFirst={!hasEveryday} />
          {known && <Months o={o} />}
        </>
      )}
      <CheckDays data={data} where="plan" />
      <CheckBalances data={data} today={today} only="checking" />
      <WhatIf start={start} />
    </Stack>
  )
}

/** Nothing coming in: how long her own money lasts, never a shortfall. */
function NoIncome({ cover }: { cover: ReturnType<typeof noIncomeCover> }) {
  return (
    <Panel tone="peach" className="rounded-[26px] px-5 py-5" data-testid="plan-answer">
      <h2 className="text-[25px]">No money is coming in right now.</h2>
      <p className="mt-2">
        {cover ? (
          <>
            The money you have would cover <b className="font-semibold">{cover.months < 1 ? 'less than a month' : cover.months === 1 ? 'about 1 month' : `about ${cover.months} months`}</b> of bills, groceries and transport.
          </>
        ) : (
          'Add your bills in My month to see how long the money you have would last.'
        )}
      </p>
      <p className="mt-2">When pay, a pension or benefits start, add them on What’s mine and this page will show you each week.</p>
    </Panel>
  )
}

// ---------------------------------------------------------------- the answer

const LEVEL: Record<WeekLevel, string> = { ok: 'Enough', careful: 'A bit tight', short: 'Not enough' }
const weekDates = (w: OutlookWeek) => (w.from === w.to ? shortDate(w.from) : `${shortDate(w.from)} to ${shortDate(w.to)}`)

function Answer({ o, why, allowance, today }: { o: Outlook; why: TightReason | null; allowance: number; today: IsoDate }) {
  const n = o.tight.length
  const first = o.tight[0]
  if (!first)
    return (
      <Panel className="rounded-[26px] px-5 py-5" data-testid="plan-answer">
        <h2 className="text-[25px]">No tight weeks coming up.</h2>
        <p className="mt-2">
          If things go as planned, you’ll have enough every week until <b className="font-semibold">{shortDate(o.until)}</b>.
        </p>
      </Panel>
    )
  return (
    <Panel tone="peach" className="rounded-[26px] px-5 py-5" data-testid="plan-answer">
      <h2 className="text-[25px]">{n === 1 ? '1 tight week coming up.' : `${n} tight weeks coming up.`}</h2>
      {why ? (
        <TightExplained r={why} allowance={allowance} today={today} />
      ) : (
        <>
          <p className="mt-2">
            {n > 1 ? 'The first is ' : 'It’s '}
            <b className="font-semibold">{weekDates(first)}</b>. You’d still have enough, but only about <b className="font-semibold">{fmt(Math.floor(first.lowest))}</b> left on {shortDate(first.lowestOn)}.
          </p>
          <p className="mt-2">
            <b className="font-semibold">What can help:</b> spend a little less in the days before, and leave bigger buys until after your next money comes in.
          </p>
        </>
      )}
    </Panel>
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
    <div className="mt-2 text-base" data-testid="tight-explained">
      <p>
        The tightest time is around <b className="font-semibold">{shortDate(r.lowestOn)}</b>. If things go as planned, you could be about <b className="font-semibold">{fmt(Math.ceil(r.shortBy))}</b> short{next ? `, just before ${until}` : ''}.
      </p>
      <h3 className="mt-3">What can help</h3>
      <ul className="m-0 mt-1 list-disc space-y-1 pl-5">
        {r.timing ? (
          <>
            <li>
              Spend about <b className="font-semibold">{fmt(r.perWeekLess)}</b> less {daysBetween(today, r.lowestOn) < 7 ? 'between now and' : 'a week until'} {shortDate(r.lowestOn)}.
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
            <li>Try a change at the bottom of this page to see what would make it add up.</li>
          </>
        )}
      </ul>
      <details className="group mt-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[15px] font-semibold text-amber [&::-webkit-details-marker]:hidden">
          Why this happens
          <span className="transition-transform group-open:rotate-90" aria-hidden="true">
            <Icon name="chevron" size={14} strokeWidth={2} />
          </span>
        </summary>
      {r.timing ? (
        <>
          <p className="mt-1">
            Your plan adds up over the month. The problem is timing. {r.from === today ? 'From today' : `From ${shortDate(r.from)}`} until {until}:
          </p>
          <ul className="m-0 mt-1 list-none rounded-[18px] bg-card px-3.5 py-1.5 text-[15px]">
            {row('You have', fmt(r.startAmount))}
            {billTotal > 0 && row('Bills', `−${fmt(billTotal)}`, `${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}`)}
            {r.saving > 0 && row('Moving to savings', `−${fmt(r.saving)}`)}
            {row('Everyday spending', `−${fmt(r.everyday)}`, 'Groceries, transport and spending money, at your usual pace')}
            <li className="flex justify-between gap-3 border-t border-line py-1 font-semibold">
              <span>Short by</span>
              <span className="whitespace-nowrap tabular-nums text-rose">{fmt(r.shortBy)}</span>
            </li>
          </ul>
          {r.months > 1 && <p className="mt-2 text-[15px]">The same thing happens just before your money comes in, in later months too.</p>}
        </>
      ) : (
        <p className="mt-1">Your plan is {fmt(-allowance)} short each month. More goes out than comes in, so your money gets a little lower each month.</p>
      )}
      </details>
    </div>
  )
}

/** What the weeks start from. One quiet line; the box only opens when she wants to change it, or we don't know it. */
function StartingAmount({ text, onChange, known, askFirst }: { text: string; onChange: (v: string) => void; known: boolean; askFirst: boolean }) {
  const [open, setOpen] = useState(askFirst)
  // After Done, keyboard and screen-reader users land on "Change it", not at the top of the page.
  // Only when the box closes: a later refresh of the page must never move her cursor.
  const change = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(open)
  useEffect(() => {
    if (wasOpen.current && !open) change.current?.focus({ preventScroll: true })
    wasOpen.current = open
  }, [open])
  if (!open)
    return (
      <div className="flex items-center justify-between gap-3 px-1">
        <p className="text-[15px] text-soft">
          This counts from the <b className="font-semibold text-ink">{fmt(parseAmount(text))}</b> in your everyday account.
        </p>
        <button type="button" ref={change} className={`${linkBtn} flex-none`} onClick={() => setOpen(true)}>
          Change it
        </button>
      </div>
    )
  return (
    <Card data-testid="starting-amount">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!known) return
          setOpen(false)
        }}
      >
        <Field label="How much is in your everyday account today?" htmlFor="la-start" hint={known ? 'Only for this page. To save it, change the account on What’s mine.' : 'Look in your bank app and type the amount. Then you’ll see each week.'}>
          <MoneyInput id="la-start" value={text} onChange={onChange} />
        </Field>
        {known && (
          <button type="submit" className={btn('solid', 'md')}>
            Done
          </button>
        )}
      </form>
    </Card>
  )
}

/** Dollars only: phones' number pads have no minus key, so nothing here ever needs one. */
function MoneyInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <span className="relative block max-w-[260px]">
      <span aria-hidden="true" className="absolute inset-y-0 left-4 grid place-items-center text-[17px] text-soft">
        $
      </span>
      <input id={id} className={`${inputCls} pl-8`} type="text" inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))} />
    </span>
  )
}

// ---------------------------------------------------------------- month by month

function LevelPill({ level }: { level: WeekLevel }) {
  return <Pill tone={level === 'ok' ? 'ok' : level === 'careful' ? 'warn' : 'over'}>{LEVEL[level]}</Pill>
}

function Months({ o }: { o: Outlook }) {
  const [open, setOpen] = useState<string | null>(null)
  const id = useId()
  return (
    <Card className="px-5 pt-5 pb-2" data-testid="look-ahead">
      <h2>Month by month</h2>
      <Muted className="mt-1">Tap a month to see its weeks.</Muted>
      <ul className="m-0 mt-2 list-none p-0">
        {o.months.map((m) => {
          const tight = m.weeks.filter((w) => w.level !== 'ok').length
          const isOpen = open === m.month
          return (
            <li key={m.month} className="border-t border-line first:border-t-0">
              <button type="button" aria-expanded={isOpen} aria-controls={`${id}-${m.month}`} onClick={() => setOpen(isOpen ? null : m.month)} className="flex min-h-[60px] w-full items-center gap-3 py-2.5 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold">{monthName(m.month)}</span>
                  <span className="block text-[15px] text-soft">{tight === 0 ? 'Enough every week' : tight === 1 ? '1 tight week' : `${tight} tight weeks`}</span>
                </span>
                <LevelPill level={m.level} />
                <span className={`text-soft transition-transform ${isOpen ? 'rotate-90' : ''}`} aria-hidden="true">
                  <Icon name="chevron" size={14} strokeWidth={2} />
                </span>
              </button>
              {isOpen && (
                <ul id={`${id}-${m.month}`} className="m-0 mb-3 list-none rounded-[18px] bg-warm px-3.5 py-1">
                  {m.weeks.map((w) => (
                    <WeekRow key={w.from} w={w} />
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

const monthName = (iso: IsoDate) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'long' })

/** One week: the dates, whether there's enough, and (tapped) what comes in and goes out. */
function WeekRow({ w }: { w: OutlookWeek }) {
  const [open, setOpen] = useState(false)
  return (
    <li className="border-t border-line first:border-t-0">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-[52px] w-full items-center justify-between gap-3 py-2 text-left">
        <span className="min-w-0">
          <span className="block font-semibold">{weekDates(w)}</span>
          <span className="block text-sm text-soft">{w.lowest < 0 ? `About ${fmt(Math.ceil(-w.lowest))} short` : `At least ${fmt(Math.floor(w.lowest))} left`}</span>
        </span>
        <LevelPill level={w.level} />
      </button>
      {open && (
        <div className="border-t border-line py-2 text-[15px]">
          {w.week.events.map((e, i) => (
            <div key={i} className="flex justify-between gap-3 py-1">
              <span>
                {shortDate(e.date)}: {e.name}
                {e.kind === 'support' ? ' (if it arrives)' : ''}
              </span>
              <span className={`whitespace-nowrap tabular-nums ${e.amount > 0 ? 'text-sage-dark' : ''}`}>
                {e.amount > 0 ? '+' : '−'}
                {fmt(Math.abs(e.amount))}
              </span>
            </div>
          ))}
          <div className="flex justify-between gap-3 py-1">
            <span>Groceries, transport and spending money</span>
            <span className="tabular-nums">−{fmt(w.week.everyday)}</span>
          </div>
        </div>
      )}
    </li>
  )
}

// ---------------------------------------------------------------- what if

const ABOUT: Record<Choice, { title: string; eg: string }> = {
  income: { title: 'The money coming in changes', eg: 'A new job, fewer hours, or benefits' },
  support: { title: 'My support payments stop', eg: 'See how you’d manage without them' },
  bill: { title: 'A bill goes up or down', eg: 'Like higher rent, or a cheaper home' },
  new: { title: 'I have something new to pay every month', eg: 'Like childcare or a car payment' },
  cost: { title: 'I have something big to pay once', eg: 'Like legal fees or a car repair' },
  sum: { title: 'I get a sum of money once', eg: 'Like a settlement or a tax refund' },
}

/** One change at a time: pick it, type one amount, read one answer. */
function WhatIf({ start }: { start: number }) {
  const { view } = useMoney()
  const { h, today } = view!
  const bills = h.categories.filter((c) => c.bucket === 'fixed' && c.id)
  const hasSupport = h.income.some((i) => i.isSupport)
  // "Thinking about keeping the home?" on A big sum opens here with the bill question ready.
  const asked = Route.useSearch().try
  const [choice, setChoice] = useState<Choice | null>(asked && (asked !== 'support' || hasSupport) ? asked : null)
  const [billId, setBillId] = useState('')
  const [amount, setAmount] = useState('')
  const bill = bills.find((b) => b.id === billId)
  const ownNow = sumMoney(h.income.filter((i) => !i.isSupport).map((i) => i.amount))

  // The list and the question are different heights: bring the top of whichever is showing into view.
  const section = useRef<HTMLElement>(null)
  const shown = useRef<Choice | null>(null)
  useEffect(() => {
    if (shown.current === choice) return
    shown.current = choice
    section.current?.scrollIntoView({ block: 'start' })
  }, [choice])

  const pick = (c: Choice | null) => {
    setChoice(c)
    setAmount('')
    setBillId('')
  }
  const options = CHOICES.filter((c) => (c !== 'support' || hasSupport) && (c !== 'bill' || bills.length > 0))
  const typed = /\d/.test(amount)
  const n = parseAmount(amount)
  // 0 is an answer for pay or a bill ("it stops"), but not for a cost or a sum.
  const c: WhatIfChanges | null =
    choice === 'support' ? { supportStops: true }
    : !choice || !typed ? null
    : choice === 'income' ? { ownIncome: n }
    : choice === 'bill' ? (bill ? { billChange: { categoryId: bill.id, amount: n } } : null)
    : n <= 0 ? null
    : choice === 'new' ? { newMonthlyCost: n }
    : { oneOff: choice === 'cost' ? -n : n }

  if (!choice)
    return (
      <section ref={section} id="what-if" data-testid="what-if" className="mt-3 grid scroll-mt-[calc(var(--top-band,0px)+60px)] gap-3.5">
        <div className="px-1">
          <h2 className="text-[25px]">What if something changes?</h2>
          <Muted className="mt-1 text-[16px]">Tap one to see if you’d be OK. It’s only for trying things out: nothing in your plan changes.</Muted>
        </div>
        <div className="grid gap-2.5">
          {options.map((k) => (
            <button key={k} type="button" onClick={() => pick(k)} className="flex min-h-[64px] items-center gap-3 rounded-[22px] bg-card px-[18px] py-3 text-left shadow-card">
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-semibold">{ABOUT[k].title}</span>
                <span className="block text-[15px] text-soft">{ABOUT[k].eg}</span>
              </span>
              <span className="text-soft" aria-hidden="true">
                <Icon name="chevron" size={14} strokeWidth={2} />
              </span>
            </button>
          ))}
        </div>
      </section>
    )

  return (
    <section ref={section} id="what-if" data-testid="what-if" className="mt-3 grid scroll-mt-[calc(var(--top-band,0px)+60px)] gap-3.5">
      <h2 className="px-1 text-[25px]">What if something changes?</h2>
      <Card>
        <h3 className="mb-3 text-[17px]">{ABOUT[choice].title}</h3>
        {choice === 'income' && (
          <Field label="How much would you get each month?" htmlFor="wi-amount" hint={`${ownNow > 0 ? `Now it’s ${fmt(ownNow)}. ` : ''}${hasSupport ? 'Don’t count support payments.' : ''}`}>
            <MoneyInput id="wi-amount" value={amount} onChange={setAmount} />
          </Field>
        )}
        {choice === 'bill' && (
          <>
            <Field label="Which bill?" htmlFor="wi-bill">
              <select id="wi-bill" className={inputCls} value={billId} onChange={(e) => setBillId(e.target.value)}>
                <option value="">Choose a bill</option>
                {bills.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </Field>
            {bill && (
              <Field label="How much would it be each month?" htmlFor="wi-amount" hint={`Now it’s ${fmt(bill.monthlyLimit)} a month.`}>
                <MoneyInput id="wi-amount" value={amount} onChange={setAmount} />
              </Field>
            )}
          </>
        )}
        {choice === 'new' && (
          <Field label="How much would it be each month?" htmlFor="wi-amount">
            <MoneyInput id="wi-amount" value={amount} onChange={setAmount} />
          </Field>
        )}
        {choice === 'cost' && (
          <Field label="How much do you need to pay?" htmlFor="wi-amount">
            <MoneyInput id="wi-amount" value={amount} onChange={setAmount} />
          </Field>
        )}
        {choice === 'sum' && (
          <Field label="How much would you get?" htmlFor="wi-amount">
            <MoneyInput id="wi-amount" value={amount} onChange={setAmount} />
          </Field>
        )}
        <div aria-live="polite">{c && <Result c={c} choice={choice} start={start} today={today} billName={bill?.name} onMonthly={() => pick('new')} />}</div>
      </Card>
      <button type="button" className={btn('plain', 'md')} onClick={() => pick(null)}>
        Try something else
      </button>
    </section>
  )
}

function Result({ c, choice, start, today, billName, onMonthly }: { c: WhatIfChanges; choice: Choice; start: number; today: IsoDate; billName?: string; onMonthly: () => void }) {
  const { view } = useMoney()
  const { h } = view!
  const then = applyWhatIf(h, c)
  const a = whatIfAnswer(h, c, outlook(lookAhead(then, today, start), then))
  const r = whatIf(h, c)
  const pair = a.weekly ? { label: 'Spending money each week', ...a.weekly } : a.savings ? { label: 'Your savings', ...a.savings } : null
  const whole = (n: number) => fmt(Math.round(n))
  return (
    <div data-testid="what-if-answer">
      <Panel tone={a.tone === 'good' ? 'sage' : 'peach'}>
        <p className="soft text-[23px] leading-[1.2]">{a.title}</p>
        <p className="mt-1.5 text-base">{a.body}</p>
      </Panel>
      {pair && (
        <div className="mt-3.5">
          <p className="text-[15px] text-soft">{pair.label}</p>
          <div className="mt-1.5 grid grid-cols-2 gap-2.5">
            {(
              [
                ['Now', pair.now],
                ['If this happens', pair.then],
              ] as const
            ).map(([label, n]) => (
              <div key={label} className="rounded-[18px] bg-warm px-3.5 py-3">
                <span className="block text-sm text-soft">{label}</span>
                <span className="soft block text-[27px] leading-tight">{whole(n)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="mt-3.5 flex flex-wrap gap-2">
        {choice === 'cost' && a.tone === 'hard' && (
          <button type="button" className={btn('ghost', 'sm')} onClick={onMonthly}>
            Try paying monthly
          </button>
        )}
        {choice === 'sum' && (
          <Link to="/big-sum" className={btn('ghost', 'sm')}>
            Plan for a big sum
          </Link>
        )}
        <Link
          to="/ask"
          state={{ ask: `I’m thinking through a change: ${describe(c, billName)}. My spending money would go from ${fmt(r.before.plan.flexibleAllowance)} to ${fmt(r.after.plan.flexibleAllowance)} a month. Can you help me think it through?` }}
          className={btn('ghost', 'sm')}
        >
          Talk it through with Monelle
        </Link>
      </div>
      <p className="mt-3 text-[13px] text-soft">A guess based on your plan, not a promise.</p>
    </div>
  )
}

function describe(c: WhatIfChanges, billName?: string): string {
  if (c.ownIncome != null) return `the money coming in becomes ${fmt(c.ownIncome)} a month`
  if (c.supportStops) return 'support payments stop'
  if (c.billChange) return `${billName ?? 'a bill'} becomes ${fmt(c.billChange.amount)} a month`
  if (c.newMonthlyCost) return `a new cost of ${fmt(c.newMonthlyCost)} a month`
  const n = c.oneOff ?? 0
  return `${n > 0 ? 'I get' : 'I need to pay'} ${fmt(Math.abs(n))}, once`
}
